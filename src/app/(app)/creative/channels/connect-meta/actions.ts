"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { assertPlanFeature } from "@/lib/planLimits";
import { canManageIntegrations } from "@/lib/rbac";
import { decryptToken } from "@/lib/tokenCrypto";
import { upsertBrandAccount } from "@/lib/brandSocialAccounts";
import type { MetaConnectablePage } from "@/lib/metaOAuth";

type PendingPayload = { brandId: string; pages: MetaConnectablePage[]; issuedAt: number };

const PENDING_MAX_AGE_MS = 10 * 60 * 1000;

export async function readPendingMetaConnect(): Promise<PendingPayload | null> {
  const session = await requireSessionOrRedirect();
  await assertPlanFeature("creative");
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const cookieStore = await cookies();
  const raw = cookieStore.get("meta_oauth_pending")?.value;
  if (!raw) return null;
  try {
    const payload = JSON.parse(decryptToken(raw)) as PendingPayload;
    if (Date.now() - payload.issuedAt > PENDING_MAX_AGE_MS) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Finishes the "Connect with Facebook" flow once the staff member has
 * picked a Page from the OAuth callback's candidate list — stores the
 * Page's own long-lived token as the brand's FACEBOOK connection, and (if
 * the Page has one linked) the same token as its INSTAGRAM connection too,
 * reusing the exact same encrypted-storage path as the manual-token form.
 */
export async function finalizeMetaConnect(formData: FormData) {
  const session = await requireSessionOrRedirect();
  await assertPlanFeature("creative");
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const pending = await readPendingMetaConnect();
  const cookieStore = await cookies();
  cookieStore.delete("meta_oauth_pending");

  if (!pending) {
    redirect("/creative/channels?error=" + encodeURIComponent("That connection attempt expired — try connecting again."));
  }

  const pageId = String(formData.get("pageId") ?? "");
  const connectInstagram = formData.get("connectInstagram") === "on";
  const page = pending.pages.find((p) => p.id === pageId);
  if (!page) {
    redirect(
      "/creative/channels?brand=" + encodeURIComponent(pending.brandId) + "&error=" + encodeURIComponent("Pick a Page to connect."),
    );
  }

  await upsertBrandAccount({
    brandId: pending.brandId,
    platform: "FACEBOOK",
    accessToken: page.accessToken,
    externalAccountId: page.id,
    connectedByEmail: session.email,
  });

  let message = `Facebook connected (${page.name}).`;
  if (connectInstagram && page.instagramBusinessId) {
    await upsertBrandAccount({
      brandId: pending.brandId,
      platform: "INSTAGRAM",
      accessToken: page.accessToken,
      externalAccountId: page.instagramBusinessId,
      connectedByEmail: session.email,
    });
    message = `Facebook and Instagram connected (${page.name}${page.instagramUsername ? ` / @${page.instagramUsername}` : ""}).`;
  }

  revalidatePath("/creative/channels");
  redirect("/creative/channels?brand=" + encodeURIComponent(pending.brandId) + "&message=" + encodeURIComponent(message));
}
