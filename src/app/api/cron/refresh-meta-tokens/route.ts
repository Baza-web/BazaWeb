import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decryptToken, encryptToken } from "@/lib/tokenCrypto";
import { exchangeForLongLivedToken, metaConnectConfigured } from "@/lib/metaOAuth";

/**
 * Meta's long-lived Page tokens last ~60 days. Re-exchanging a still-valid
 * token for a fresh one (Meta's own documented pattern) keeps a brand's
 * Facebook/Instagram connection alive indefinitely without anyone having to
 * click "Connect with Facebook" again — as long as this cron runs well
 * inside that 60-day window (see DEPLOY.md: every 7 days). A token
 * connected via the manual-paste flow refreshes the same way, as long as
 * it was itself a long-lived token to start with; nothing here depends on
 * how the token was originally obtained. A deployment-wide `.env` fallback
 * token (FACEBOOK_PAGE_ACCESS_TOKEN etc.) isn't touched here at all — it's
 * never stored as a BrandSocialAccount row, only read directly from the
 * environment, so it isn't in the `accounts` list below.
 */
export async function GET(request: Request) {
  const cronToken = process.env.CRON_TOKEN;
  if (!cronToken) {
    return NextResponse.json({ error: "CRON_TOKEN is not configured." }, { status: 500 });
  }
  const { searchParams } = new URL(request.url);
  if (searchParams.get("token") !== cronToken) {
    return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  }
  if (!metaConnectConfigured()) {
    return NextResponse.json({ skipped: "META_APP_ID/META_APP_SECRET are not configured." });
  }

  const accounts = await db.brandSocialAccount.findMany({ where: { platform: { in: ["FACEBOOK", "INSTAGRAM"] } } });

  let refreshed = 0;
  let failed = 0;

  for (const account of accounts) {
    try {
      const currentToken = decryptToken(account.accessTokenEncrypted);
      const freshToken = await exchangeForLongLivedToken(currentToken);
      await db.brandSocialAccount.update({
        where: { id: account.id },
        data: { accessTokenEncrypted: encryptToken(freshToken), lastError: null },
      });
      refreshed++;
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : "Unknown error refreshing the Meta token.";
      await db.brandSocialAccount.update({ where: { id: account.id }, data: { lastError: `Token refresh failed: ${message}` } });
    }
  }

  return NextResponse.json({ checked: accounts.length, refreshed, failed });
}
