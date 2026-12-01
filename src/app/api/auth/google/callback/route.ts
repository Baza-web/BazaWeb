import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { createSessionCookie } from "@/lib/auth";
import { exchangeGoogleCode, verifyGoogleIdToken } from "@/lib/google-auth";
import { absoluteUrl } from "@/lib/requestOrigin";

function redirectToLogin(request: Request, message: string) {
  return NextResponse.redirect(absoluteUrl(request, "/login", { error: message }));
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_oauth_state")?.value;
  cookieStore.delete("google_oauth_state");

  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectToLogin(request, "Google sign-in failed (invalid request). Please try again.");
  }

  let email: string;
  try {
    const idToken = await exchangeGoogleCode(code);
    ({ email } = await verifyGoogleIdToken(idToken));
  } catch (err) {
    console.error("Google sign-in failed", err);
    return redirectToLogin(request, "Google sign-in failed. Please try again or use your password.");
  }

  const staff = await db.staff.findUnique({ where: { email: email.toLowerCase() } });
  if (!staff || !staff.active) {
    return redirectToLogin(
      request,
      "No active Baza Boutique account found for that Google account. Ask your admin to add you under Staff.",
    );
  }

  await createSessionCookie({
    staffId: staff.id,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    roles: Array.from(new Set([staff.role, ...staff.additionalRoles])),
    branchId: staff.branchId,
    businessId: staff.businessId,
  });

  return NextResponse.redirect(absoluteUrl(request, "/dashboard"));
}
