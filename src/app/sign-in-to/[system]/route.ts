import { NextResponse } from "next/server";
import { requireSessionOrRedirect } from "@/lib/auth";
import { makePass, type Refused } from "@/lib/oneLogin";
import { absoluteUrl } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

const NEXT: Record<Exclude<Refused, "not-owner">, [string, Record<string, string>]> = {
  "no-phone-code": ["/account", { need: "phone-code" }],
  off: ["/platform-admin/clients", {}],
  "bad-request": ["/dashboard", {}],
};

/** Another system asks for a pass for the platform owner (docs/one-login.md, step 2). */
export async function GET(request: Request, { params }: { params: Promise<{ system: string }> }) {
  const session = await requireSessionOrRedirect();
  const result = await makePass(session, (await params).system, new URL(request.url).searchParams.get("challenge"));
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  if ("to" in result) return NextResponse.redirect(result.to, { status: 303, headers });
  if (result.refused === "not-owner") return new NextResponse("You don't have access to this page.", { status: 403, headers });
  return NextResponse.redirect(absoluteUrl(request, ...NEXT[result.refused]), { status: 303, headers });
}
