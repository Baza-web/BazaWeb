"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { assertPlanFeature } from "@/lib/planLimits";
import { canManageIntegrations } from "@/lib/rbac";
import { decryptToken } from "@/lib/tokenCrypto";
import { upsertBrandAccount } from "@/lib/brandSocialAccounts";
import type { GoogleConnectableLocation } from "@/lib/googleBusiness";

type PendingPayload = { brandId: string; refreshToken: string; locations: GoogleConnectableLocation[]; issuedAt: number };

const PENDING_MAX_AGE_MS = 10 * 60 * 1000;

export async function readPendingGoogleBusinessConnect(): Promise<PendingPayload | null> {
  const session = await requireSessionOrRedirect();
  await assertPlanFeature("creative");
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const cookieStore = await cookies();
  const raw = cookieStore.get("google_business_oauth_pending")?.value;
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
 * Finishes the "Connect with Google" flow once the staff member has picked a
 * location from the OAuth callback's candidate list — stores the Google
 * refresh token (not an access token, which expires in about an hour) as the
 * brand's GOOGLE_BUSINESS connection, reusing the exact same encrypted-storage
 * path as every other channel. Auto-publish isn't wired up yet (see the
 * Channels page's own note for GOOGLE_BUSINESS), so connecting here only
 * records which location this brand maps to — a Creative drafts the caption
 * as usual and copies it across to Google Business Profile by hand.
 */
export async function finalizeGoogleBusinessConnect(formData: FormData) {
  const session = await requireSessionOrRedirect();
  await assertPlanFeature("creative");
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const pending = await readPendingGoogleBusinessConnect();
  const cookieStore = await cookies();
  cookieStore.delete("google_business_oauth_pending");

  if (!pending) {
    redirect("/creative/channels?error=" + encodeURIComponent("That connection attempt expired — try connecting again."));
  }

  const locationName = String(formData.get("locationName") ?? "");
  const location = pending.locations.find((l) => l.name === locationName);
  if (!location) {
    redirect(
      "/creative/channels?brand=" +
        encodeURIComponent(pending.brandId) +
        "&error=" +
        encodeURIComponent("Pick a location to connect."),
    );
  }

  await upsertBrandAccount({
    brandId: pending.brandId,
    platform: "GOOGLE_BUSINESS",
    accessToken: pending.refreshToken,
    externalAccountId: location.name,
    connectedByEmail: session.email,
  });

  revalidatePath("/creative/channels");
  redirect(
    "/creative/channels?brand=" +
      encodeURIComponent(pending.brandId) +
      "&message=" +
      encodeURIComponent(`Google Business Profile connected (${location.title}).`),
  );
}
