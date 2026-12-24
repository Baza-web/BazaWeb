import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { createSessionCookie, createPendingLoginCookie, switchedOffMessage, toLinkedAccount } from "@/lib/auth";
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

  // Email is unique per business, not globally — the same person can have a
  // separate Staff row in more than one business (see login/actions.ts).
  // Google already proves identity, so every active row for this email is
  // legitimately theirs; no password check to narrow it down.
  const candidates = await db.staff.findMany({ where: { email: email.toLowerCase() }, include: { business: true } });
  const activeCandidates = candidates.filter((c) => c.active);
  if (activeCandidates.length === 0) {
    return redirectToLogin(
      request,
      "No active account found for that Google account. Ask your admin to add you under Staff.",
    );
  }

  const open = activeCandidates.filter((c) => c.business.active);
  if (open.length === 0) return redirectToLogin(request, switchedOffMessage(activeCandidates.map((c) => c.business.name)));
  const accounts = open.map(toLinkedAccount);
  if (accounts.length === 1) {
    await createSessionCookie(accounts[0]);
    return NextResponse.redirect(absoluteUrl(request, "/dashboard"));
  }

  await createPendingLoginCookie(accounts);
  return NextResponse.redirect(absoluteUrl(request, "/login/choose-business"));
}
