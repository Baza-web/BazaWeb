import { NextResponse } from "next/server";
import { sweepSupport } from "@/lib/support";

export const dynamic = "force-dynamic";

/**
 * Every 5 minutes (see DEPLOY.md, "Customer support"): answers questions the
 * assistant didn't get to, reminds the platform owner of the ones waiting for
 * a person, and closes answered ones nobody came back to. Same auth as every
 * other cron route. The response holds counts only.
 */
export async function GET(request: Request) {
  const cronToken = process.env.CRON_TOKEN;
  if (!cronToken) return NextResponse.json({ error: "CRON_TOKEN is not configured." }, { status: 500 });
  if (new URL(request.url).searchParams.get("token") !== cronToken) {
    return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  }
  return NextResponse.json({ ok: true, ...(await sweepSupport()) });
}
