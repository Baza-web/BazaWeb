"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { upsertBrandAccount, removeBrandAccount } from "@/lib/brandSocialAccounts";
import { packWordPressCredential } from "@/lib/wordpress";
import { packShopifyCredential } from "@/lib/shopify";

const platformSchema = z.enum(["INSTAGRAM", "FACEBOOK", "PINTEREST", "TELEGRAM", "BLUESKY", "WORDPRESS", "SHOPIFY", "YOUTUBE"]);

const EXTERNAL_ID_LABEL: Record<z.infer<typeof platformSchema>, string> = {
  INSTAGRAM: "Instagram business account id",
  FACEBOOK: "Facebook Page id",
  PINTEREST: "Pinterest board id",
  TELEGRAM: "Telegram channel chat id",
  BLUESKY: "Bluesky handle",
  WORDPRESS: "WordPress site URL",
  SHOPIFY: "Shopify shop domain",
  YOUTUBE: "YouTube channel ID",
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
  let externalAccountId = String(formData.get("externalAccountId") ?? "").trim();
  const extraField = String(formData.get("extraField") ?? "").trim();

  if (!accessToken || !externalAccountId || ((platform === "WORDPRESS" || platform === "SHOPIFY") && !extraField)) {
    redirect(
      "/creative/channels?brand=" +
        encodeURIComponent(brandId) +
        "&error=" +
        encodeURIComponent(`The access credential and ${EXTERNAL_ID_LABEL[platform]} are both required.`),
    );
  }

  // WordPress needs a username alongside the application password, and
  // Shopify's Dev Dashboard hands out a Client ID + Client Secret instead of
  // a single token — the generic BrandSocialAccount model only has one
  // opaque token string, so each pair is packed together (see wordpress.ts
  // and shopify.ts's own doc comments).
  if (platform === "WORDPRESS") {
    accessToken = packWordPressCredential({ username: extraField, applicationPassword: accessToken });
  }
  if (platform === "SHOPIFY") {
    externalAccountId = externalAccountId.toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
    accessToken = packShopifyCredential({ clientId: extraField, clientSecret: accessToken });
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
