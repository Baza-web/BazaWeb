import { NextResponse } from "next/server";
import { runAllShelves } from "@/lib/shopifyShelf";

export const dynamic = "force-dynamic";

/** Brings every connected Shopify collection up to date now. The app does this by itself every few minutes (src/lib/timers.ts); this is for doing it by hand or from a test. */
export async function GET(request: Request) {
  const cronToken = process.env.CRON_TOKEN;
  if (!cronToken) return NextResponse.json({ error: "CRON_TOKEN is not configured." }, { status: 500 });
  if (new URL(request.url).searchParams.get("token") !== cronToken) return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  return NextResponse.json(await runAllShelves());
}
