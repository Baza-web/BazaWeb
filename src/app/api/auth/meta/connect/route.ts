import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { requireSessionOrRedirect } from "@/lib/auth";
import { hasPlanFeature } from "@/lib/planLimits";
import { canManageIntegrations } from "@/lib/rbac";
import { absoluteUrl } from "@/lib/requestOrigin";
import { metaConnectConfigured, buildMetaAuthUrl } from "@/lib/metaOAuth";

export async function GET(request: Request) {
  const session = await requireSessionOrRedirect();
  if (!(await hasPlanFeature("creative"))) {
    return NextResponse.json({ error: "Plan feature unavailable" }, { status: 403 });
  }
  if (!canManageIntegrations(session.roles)) {
    return NextResponse.redirect(absoluteUrl(request, "/dashboard"));
  }

  const { searchParams } = new URL(request.url);
  const brandId = searchParams.get("brand");
  if (!brandId) {
    return NextResponse.redirect(absoluteUrl(request, "/creative/channels", { error: "Pick a brand first." }));
  }

  if (!metaConnectConfigured()) {
    return NextResponse.redirect(
      absoluteUrl(request, "/creative/channels", {
        brand: brandId,
        error: "Facebook/Instagram login isn't set up on this server yet. See DEPLOY.md.",
      }),
    );
  }

  const state = crypto.randomUUID();
  const cookieStore = await cookies();
  const cookieOpts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 600 };
  cookieStore.set("meta_oauth_state", state, cookieOpts);
  cookieStore.set("meta_oauth_brand", brandId, cookieOpts);

  return NextResponse.redirect(buildMetaAuthUrl(state));
}
