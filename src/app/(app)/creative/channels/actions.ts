"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { upsertBrandAccount, removeBrandAccount } from "@/lib/brandSocialAccounts";
import { packWordPressCredential } from "@/lib/wordpress";

const platformSchema = z.enum(["INSTAGRAM", "FACEBOOK", "PINTEREST", "TELEGRAM", "BLUESKY", "WORDPRESS", "SHOPIFY"]);

const EXTERNAL_ID_LABEL: Record<z.infer<typeof platformSchema>, string> = {
  INSTAGRAM: "Instagram business account id",
  FACEBOOK: "Facebook Page id",
  PINTEREST: "Pinterest board id",
  TELEGRAM: "Telegram channel chat id",
  BLUESKY: "Bluesky handle",
  WORDPRESS: "WordPress site URL",
  SHOPIFY: "Shopify shop domain",
};

/**
 * Connecting a brand's own account on any platform — Owner-only
 * (canManageIntegrations), same bar as the Google Drive connection: this
 * hands the app a live, reusable external credential. Only ever stores the
 * token encrypted (see brandSocialAccounts.ts).
 */
export async function connectChannel(brandId: string, platformRaw: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const platform = platformSchema.parse(platformRaw);
  await db.brand.findUniqueOrThrow({ where: { id: brandId } });

  let accessToken = String(formData.get("accessToken") ?? "").trim();
  const externalAccountId = String(formData.get("externalAccountId") ?? "").trim();
  const extraField = String(formData.get("extraField") ?? "").trim();

  if (!accessToken || !externalAccountId || (platform === "WORDPRESS" && !extraField)) {
    redirect(
      "/creative/channels?brand=" +
        encodeURIComponent(brandId) +
        "&error=" +
        encodeURIComponent(`The access credential and ${EXTERNAL_ID_LABEL[platform]} are both required.`),
    );
  }

  // WordPress needs a username alongside the application password — the
  // generic BrandSocialAccount model only has one opaque token string, so
  // they're packed together (see wordpress.ts's own doc comment).
  if (platform === "WORDPRESS") {
    accessToken = packWordPressCredential({ username: extraField, applicationPassword: accessToken });
  }

  await upsertBrandAccount({ brandId, platform, accessToken, externalAccountId, connectedByEmail: session.email });

  revalidatePath("/creative/channels");
  redirect("/creative/channels?brand=" + encodeURIComponent(brandId) + "&message=" + encodeURIComponent(`${platform} connected.`));
}

export async function disconnectChannel(brandId: string, platformRaw: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const platform = platformSchema.parse(platformRaw);
  await removeBrandAccount(brandId, platform);

  revalidatePath("/creative/channels");
  redirect("/creative/channels?brand=" + encodeURIComponent(brandId) + "&message=" + encodeURIComponent(`${platform} disconnected.`));
}
