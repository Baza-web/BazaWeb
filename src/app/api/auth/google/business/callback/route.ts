import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireSessionOrRedirect } from "@/lib/auth";
import { hasPlanFeature } from "@/lib/planLimits";
import { canManageIntegrations } from "@/lib/rbac";
import { absoluteUrl } from "@/lib/requestOrigin";
import { encryptToken } from "@/lib/tokenCrypto";
import { exchangeGoogleBusinessCode, listConnectableLocations, GoogleBusinessAccessNotGrantedError } from "@/lib/googleBusiness";

function redirectToChannels(request: Request, brandId: string | null, params: Record<string, string>) {
  return NextResponse.redirect(absoluteUrl(request, "/creative/channels", brandId ? { brand: brandId, ...params } : params));
}

export async function GET(request: Request) {
  const session = await requireSessionOrRedirect();
  if (!(await hasPlanFeature("creative"))) {
    return NextResponse.json({ error: "Plan feature unavailable" }, { status: 403 });
  }
  if (!canManageIntegrations(session.roles)) {
    return NextResponse.redirect(absoluteUrl(request, "/dashboard"));
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const googleError = searchParams.get("error");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_business_oauth_state")?.value;
  const brandId = cookieStore.get("google_business_oauth_brand")?.value ?? null;
  cookieStore.delete("google_business_oauth_state");
  cookieStore.delete("google_business_oauth_brand");

  if (googleError) {
    return redirectToChannels(request, brandId, { error: `Google login was cancelled or denied: ${googleError}` });
  }
  if (!code || !state || !expectedState || state !== expectedState || !brandId) {
    return redirectToChannels(request, brandId, { error: "Google connection failed (invalid request). Please try again." });
  }

  try {
    const tokens = await exchangeGoogleBusinessCode(code);
    if (!tokens.refresh_token) {
      return redirectToChannels(request, brandId, {
        error:
          "Google didn't give us a reusable connection this time — if you've connected this Google account to this app before, remove its access at myaccount.google.com/permissions first, then try again.",
      });
    }

    const locations = await listConnectableLocations(tokens.access_token);
    if (locations.length === 0) {
      return redirectToChannels(request, brandId, {
        error: "No Google Business Profile locations found for that account — make sure you're a manager of the location you want to connect, then try again.",
      });
    }

    const payload = JSON.stringify({ brandId, refreshToken: tokens.refresh_token, locations, issuedAt: Date.now() });
    cookieStore.set("google_business_oauth_pending", encryptToken(payload), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
  } catch (err) {
    if (err instanceof GoogleBusinessAccessNotGrantedError) {
      return redirectToChannels(request, brandId, { error: err.message });
    }
    console.error("Google Business OAuth connect failed", err);
    return redirectToChannels(request, brandId, { error: "Google connection failed. Please try again." });
  }

  return NextResponse.redirect(absoluteUrl(request, "/creative/channels/connect-google-business", { brand: brandId }));
}
