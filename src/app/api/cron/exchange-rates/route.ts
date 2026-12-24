import { NextResponse } from "next/server";
import { refreshPublishedRates } from "@/lib/exchangeRates";

// Always run fresh.
export const dynamic = "force-dynamic";

/**
 * Triggered once a day by a cron job on the server (see DEPLOY.md,
 * "Currencies and exchange rates"): saves the day's published exchange rates
 * and brings the converted book value of every unsold stone priced in another
 * currency up to date. Same shared CRON_TOKEN as the other cron routes.
 *
 * With no session there is no "current business", so everything underneath
 * names the business it is working on (see src/lib/exchangeRates.ts). If the
 * source is down nothing changes: yesterday's rates stay, with their date.
 */
export async function GET(request: Request) {
  const cronToken = process.env.CRON_TOKEN;
  if (!cronToken) return NextResponse.json({ error: "CRON_TOKEN is not configured." }, { status: 500 });
  if (new URL(request.url).searchParams.get("token") !== cronToken) {
    return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  }
  const result = await refreshPublishedRates();
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
