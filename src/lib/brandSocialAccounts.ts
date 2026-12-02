import "server-only";
import { db } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";
import { encryptToken, decryptToken } from "./tokenCrypto";
import type { ConnectedPlatform } from "@prisma/client";

export type ResolvedBrandAccount = { accessToken: string; externalAccountId: string };

/**
 * Used by the publish cron jobs (unscoped — crons run with no session) and
 * by anything that actually needs to call out to the platform. Never
 * expose the return value to the client; it carries the live, decrypted
 * token.
 */
export async function getBrandAccount(
  brandId: string,
  platform: ConnectedPlatform,
): Promise<ResolvedBrandAccount | null> {
  const row = await db.brandSocialAccount.findUnique({ where: { brandId_platform: { brandId, platform } } });
  if (!row) return null;
  return { accessToken: decryptToken(row.accessTokenEncrypted), externalAccountId: row.externalAccountId };
}

/** For the Channels page — connection status only, token never leaves this file. */
export async function listBrandAccounts(brandId: string) {
  const rows = await db.brandSocialAccount.findMany({ where: { brandId } });
  return new Map(rows.map((r) => [r.platform, r]));
}

/**
 * Caller (a server action) is responsible for checking canManageIntegrations
 * first — connecting hands the app a live, reusable external credential,
 * the same bar as the Google Drive connection (see that predicate's own
 * doc comment in rbac.ts).
 */
export async function upsertBrandAccount(params: {
  brandId: string;
  platform: ConnectedPlatform;
  accessToken: string;
  externalAccountId: string;
  connectedByEmail: string;
}) {
  const data = {
    accessTokenEncrypted: encryptToken(params.accessToken),
    externalAccountId: params.externalAccountId,
    connectedByEmail: params.connectedByEmail,
    connectedAt: new Date(),
    lastError: null,
  };
  await db.brandSocialAccount.upsert({
    where: { brandId_platform: { brandId: params.brandId, platform: params.platform } },
    // businessId is redundant at runtime (the tenant-scoping extension injects the
    // session's own businessId into every create regardless), but TypeScript's
    // generated input type still requires the field — see db.ts's own doc comment.
    create: { brandId: params.brandId, platform: params.platform, businessId: await requireCurrentBusinessId(), ...data },
    update: data,
  });
}

/** Same RBAC responsibility as upsertBrandAccount above. */
export async function removeBrandAccount(brandId: string, platform: ConnectedPlatform) {
  await db.brandSocialAccount.deleteMany({ where: { brandId, platform } });
}

/** Lets a publish cron record why the last attempt failed, visible on the Channels page without digging through post history. */
export async function recordBrandAccountError(brandId: string, platform: ConnectedPlatform, message: string) {
  await db.brandSocialAccount.updateMany({ where: { brandId, platform }, data: { lastError: message } });
}
