import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireSessionOrRedirect } from "@/lib/auth";
import { hasPlanFeature } from "@/lib/planLimits";
import { canManageIntegrations } from "@/lib/rbac";
import { absoluteUrl } from "@/lib/requestOrigin";
import { encryptToken } from "@/lib/tokenCrypto";
import { exchangeMetaCode, exchangeForLongLivedToken, listConnectablePages } from "@/lib/metaOAuth";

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
  const metaError = searchParams.get("error_description") || searchParams.get("error");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("meta_oauth_state")?.value;
  const brandId = cookieStore.get("meta_oauth_brand")?.value ?? null;
  cookieStore.delete("meta_oauth_state");
  cookieStore.delete("meta_oauth_brand");

  if (metaError) {
    return redirectToChannels(request, brandId, { error: `Facebook login was cancelled or denied: ${metaError}` });
  }
  if (!code || !state || !expectedState || state !== expectedState || !brandId) {
    return redirectToChannels(request, brandId, { error: "Facebook connection failed (invalid request). Please try again." });
  }

  try {
    const shortLivedToken = await exchangeMetaCode(code);
    const longLivedToken = await exchangeForLongLivedToken(shortLivedToken);
    const pages = await listConnectablePages(longLivedToken);

    if (pages.length === 0) {
      return redirectToChannels(request, brandId, {
        error: "No Facebook Pages found for that account — make sure you're an admin of the Page you want to connect, then try again.",
      });
    }

    const payload = JSON.stringify({ brandId, pages, issuedAt: Date.now() });
    cookieStore.set("meta_oauth_pending", encryptToken(payload), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
  } catch (err) {
    console.error("Meta OAuth connect failed", err);
    return redirectToChannels(request, brandId, { error: "Facebook connection failed. Please try again." });
  }

  return NextResponse.redirect(absoluteUrl(request, "/creative/channels/connect-meta", { brand: brandId }));
}
