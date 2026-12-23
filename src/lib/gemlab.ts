import "server-only";
import type { GemLabIntegration } from "@prisma/client";
import { db } from "./db";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { requireCurrentBusinessId } from "./tenantContext";
import { notifyStaff } from "./notifications";
import { GemLabApiError, gemLabApiConfigured, getMe, INTERACTIVE, type CallOptions } from "./gemlabApi";
import { GEMLAB_SCOPES } from "./gemlabContract";

/**
 * GemLab ("GEM LABS") is a separate, independently-owned multi-tenant SaaS
 * for gemstone/jewellery testing laboratories — its own repo, database, and
 * auth (see docs/gemlab-integration.md). BazaWeb calls GemLab's Partner API
 * as an external consumer, scoped to one laboratory — Gem Research Lab
 * Ceylon ("grl") — not a configurable directory, since GRL is Baza Group's
 * own lab and the only one BazaWeb businesses send stones to for now.
 *
 * This file owns the connection itself: the encrypted key, what the lab
 * says that key may do, and what happens when the lab stops accepting it.
 * The HTTP calls live in gemlabApi.ts, the response validation in
 * gemlabContract.ts, and everything about certificates and certification
 * requests in gemlabSync.ts.
 */
const DEFAULT_LABORATORY_SLUG = "grl";
export const DEFAULT_LABORATORY_NAME = "Gem Research Lab Ceylon";

/**
 * Where the lab's own STAFF system (GemlabOS) lives, from
 * GEMLAB_STAFF_APP_URL — or null when that is unset or isn't a plain
 * absolute http(s) address, in which case the menu link simply isn't
 * rendered anywhere. Only ever read from the environment: nothing a user
 * types can become this link.
 *
 * This is a plain link, not single sign-on: the lab system keeps its own
 * accounts and its own login, and the address is used exactly as configured
 * — no token, id or email is ever added to it.
 */
export function gemLabStaffAppUrl(): string | null {
  const raw = process.env.GEMLAB_STAFF_APP_URL?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.hostname || url.username || url.password) return null;
  return url.toString();
}

export function gemLabConnectConfigured() {
  return gemLabApiConfigured();
}

export async function getGemLabIntegration(businessId?: string) {
  const id = businessId ?? (await requireCurrentBusinessId());
  return db.gemLabIntegration.findUnique({ where: { id }, include: { connectedBy: true } });
}

export async function isGemLabConfigured(businessId?: string) {
  const integration = await getGemLabIntegration(businessId);
  return Boolean(integration?.enabled);
}

/** Never log or return this — it's only ever handed straight to gemlabApi.ts. */
export function apiKeyOf(integration: Pick<GemLabIntegration, "encryptedApiKey">): string {
  return decryptToken(integration.encryptedApiKey);
}

/* ------------------------------------------------------------------ */
/* What this business's key can do, in terms the UI can act on         */
/* ------------------------------------------------------------------ */

export type GemLabAccess = {
  /**
   * not_configured — this server has no GEMLAB_API_BASE_URL at all;
   * not_connected  — the business hasn't pasted a key yet;
   * needs_attention — the lab rejected the saved key (revoked/replaced);
   * ready          — connected (individual abilities below may still be off).
   */
  state: "not_configured" | "not_connected" | "needs_attention" | "ready";
  canLookupCertificates: boolean;
  canSendRequests: boolean;
  canReadRequests: boolean;
  laboratoryName: string;
};

type AccessSource = Pick<GemLabIntegration, "enabled" | "needsAttention" | "scopes" | "accessCheckedAt" | "laboratoryName">;

/**
 * A key whose access has never been checked (the lab was unreachable when
 * it was pasted) is treated as "probably fine — try it": the call itself
 * will come back 403 if not, and that 403 refreshes what we know.
 */
export function describeGemLabAccess(integration: AccessSource | null): GemLabAccess {
  const laboratoryName = integration?.laboratoryName || DEFAULT_LABORATORY_NAME;
  if (!gemLabApiConfigured()) {
    return { state: "not_configured", canLookupCertificates: false, canSendRequests: false, canReadRequests: false, laboratoryName };
  }
  if (!integration || !integration.enabled) {
    return { state: "not_connected", canLookupCertificates: false, canSendRequests: false, canReadRequests: false, laboratoryName };
  }
  if (integration.needsAttention) {
    return { state: "needs_attention", canLookupCertificates: false, canSendRequests: false, canReadRequests: false, laboratoryName };
  }
  const unknown = integration.accessCheckedAt === null;
  const has = (scope: string) => unknown || integration.scopes.includes(scope);
  return {
    state: "ready",
    canLookupCertificates: has(GEMLAB_SCOPES.certificatesRead),
    canSendRequests: has(GEMLAB_SCOPES.submissionsWrite),
    canReadRequests: has(GEMLAB_SCOPES.submissionsRead),
    laboratoryName,
  };
}

/* ------------------------------------------------------------------ */
/* Connecting / disconnecting / checking                                */
/* ------------------------------------------------------------------ */

export type ConnectResult =
  | { ok: true; verified: boolean; laboratoryName: string }
  | { ok: false; error: string };

/**
 * Stores (or replaces) this business's own GemLab Partner API key,
 * encrypted at rest. The key is checked against the lab first:
 *  - the lab says it's wrong → nothing is saved;
 *  - the lab can't be reached → it IS saved (GemLab shows a key only once,
 *    so refusing here could lose it), marked as not yet checked.
 */
export async function connectGemLab(apiKey: string, staffId: string): Promise<ConnectResult> {
  const businessId = await requireCurrentBusinessId();

  let me: Awaited<ReturnType<typeof getMe>> | null = null;
  try {
    me = await getMe(apiKey, INTERACTIVE);
  } catch (err) {
    if (err instanceof GemLabApiError && (err.kind === "unauthorized" || err.kind === "forbidden")) {
      return { ok: false, error: "The lab didn't recognise that key — check you copied all of it, or ask the lab for a new one." };
    }
    if (err instanceof GemLabApiError && err.kind === "not_configured") {
      return { ok: false, error: "This server isn't set up for GemLab yet." };
    }
    if (!(err instanceof GemLabApiError)) throw err;
    // unavailable / rate_limited / malformed: save it unchecked (see above).
  }

  const now = new Date();
  const checked = {
    scopes: me?.scopes ?? [],
    laboratoryId: me?.laboratoryId ?? null,
    laboratoryName: me?.laboratoryName ?? null,
    credentialName: me?.credentialName ?? null,
    accessCheckedAt: me ? now : null,
    needsAttention: false,
    attentionReason: null,
    attentionSince: null,
    lastRefreshError: null,
    lastRefreshErrorAt: null,
  };
  const secret = { encryptedApiKey: encryptToken(apiKey), apiKeyPrefix: apiKey.slice(0, 10) };

  const existing = await db.gemLabIntegration.findUnique({ where: { id: businessId } });
  // A key for a different laboratory can't be asked about the old one's
  // requests, so the "changed since" marker starts over with it.
  const sameLab = Boolean(existing?.laboratoryId && me?.laboratoryId && existing.laboratoryId === me.laboratoryId);

  await db.gemLabIntegration.upsert({
    where: { id: businessId },
    create: {
      id: businessId,
      businessId,
      ...secret,
      ...checked,
      laboratorySlug: DEFAULT_LABORATORY_SLUG,
      enabled: true,
      connectedByStaffId: staffId,
    },
    update: {
      ...secret,
      ...checked,
      enabled: true,
      connectedByStaffId: staffId,
      connectedAt: now,
      ...(sameLab ? {} : { requestsSyncedThrough: null }),
    },
  });

  return { ok: true, verified: Boolean(me), laboratoryName: me?.laboratoryName || DEFAULT_LABORATORY_NAME };
}

/**
 * Removes the key. Linked certificates and past requests stay on their
 * items as the last known copy (they're this business's records), but
 * nothing can refresh them until a key is connected again — and after a
 * week without a refresh they drop off the public storefront (see
 * PUBLIC_MAX_AGE_DAYS in gemlabPublic.ts).
 */
export async function disconnectGemLab() {
  const businessId = await requireCurrentBusinessId();
  await db.gemLabIntegration.delete({ where: { id: businessId } }).catch(() => {});
}

type TestConnectionResult =
  | { ok: true; laboratoryId: string; laboratoryName: string; access: GemLabAccess }
  | { ok: false; error: string };

/**
 * Calls GET /me with this business's stored key and saves what comes back
 * (which lab, which access). Also what clears a "needs attention" flag once
 * the key works again.
 */
export async function testGemLabConnection(businessId?: string): Promise<TestConnectionResult> {
  const integration = await getGemLabIntegration(businessId);
  if (!integration) return { ok: false, error: "No GemLab API key is saved yet." };

  const result = await refreshGemLabAccess(integration, INTERACTIVE);
  if (result.ok) {
    return {
      ok: true,
      laboratoryId: result.integration.laboratoryId ?? "",
      laboratoryName: result.integration.laboratoryName || DEFAULT_LABORATORY_NAME,
      access: describeGemLabAccess(result.integration),
    };
  }
  switch (result.kind) {
    case "unauthorized":
      return { ok: false, error: "The lab no longer accepts this key — ask the lab for a new one, then disconnect and paste it here." };
    case "not_configured":
      return { ok: false, error: "This server isn't set up for GemLab yet — see DEPLOY.md for GEMLAB_API_BASE_URL." };
    case "rate_limited":
      return { ok: false, error: "The lab is busy right now — try again in a minute." };
    case "malformed":
      return { ok: false, error: "The lab answered, but not in a way we understand — check GEMLAB_API_BASE_URL points at GemLab's API." };
    default:
      return { ok: false, error: "Couldn't reach the lab — check your connection and try again." };
  }
}

/**
 * Re-reads GET /me and stores it. Takes the integration row (not a session)
 * so the scheduled refresh can call it per business with no tenant context.
 */
export async function refreshGemLabAccess(
  integration: GemLabIntegration,
  options?: CallOptions,
): Promise<{ ok: true; integration: GemLabIntegration } | { ok: false; kind: GemLabApiError["kind"] }> {
  try {
    const me = await getMe(apiKeyOf(integration), options);
    const updated = await db.gemLabIntegration.update({
      where: { id: integration.id, businessId: integration.businessId },
      data: {
        scopes: me.scopes,
        laboratoryId: me.laboratoryId,
        laboratoryName: me.laboratoryName,
        credentialName: me.credentialName,
        accessCheckedAt: new Date(),
        needsAttention: false,
        attentionReason: null,
        attentionSince: null,
        // A different laboratory answering for this key: its request list is a different list.
        ...(integration.laboratoryId && integration.laboratoryId !== me.laboratoryId ? { requestsSyncedThrough: null } : {}),
      },
    });
    return { ok: true, integration: updated };
  } catch (err) {
    if (!(err instanceof GemLabApiError)) throw err;
    if (err.kind === "unauthorized") await markGemLabKeyRejected(integration);
    return { ok: false, kind: err.kind };
  }
}

/**
 * The lab answered 401 for this business's key. Flags the connection so
 * Settings shows it and the scheduled refresh stops using it, and tells
 * Owner/Admin — once, on the transition, not on every later attempt.
 */
export async function markGemLabKeyRejected(integration: Pick<GemLabIntegration, "id" | "businessId">) {
  const flagged = await db.gemLabIntegration.updateMany({
    where: { id: integration.id, businessId: integration.businessId, needsAttention: false },
    data: { needsAttention: true, attentionReason: "KEY_REJECTED", attentionSince: new Date() },
  });
  if (flagged.count === 0) return;
  await notifyCertificationManagers(
    integration.businessId,
    "GRL connection needs attention",
    "The lab no longer accepts this business's key, so certificates can't be checked. An Owner can paste a new key in Settings.",
    "/settings",
  );
}

/** Owner/Admin of ONE business — always an explicit businessId, because the scheduled refresh has no session to scope by. */
export async function notifyCertificationManagers(businessId: string, title: string, body: string, link: string) {
  const managers = await db.staff.findMany({
    where: { businessId, role: { in: ["OWNER", "ADMIN"] }, active: true },
    select: { id: true },
  });
  await Promise.all(
    managers.map((m) =>
      notifyStaff(m.id, "CERTIFICATION_UPDATE", title, body, link).catch((err) => {
        console.error("GemLab: couldn't deliver a certification notification", err instanceof Error ? err.message : err);
      }),
    ),
  );
}
