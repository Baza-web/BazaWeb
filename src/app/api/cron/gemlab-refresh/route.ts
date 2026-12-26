import { NextResponse } from "next/server";
import { gemLabConnectConfigured } from "@/lib/gemlab";
import { refreshPrinted } from "@/lib/gemlabCheck";
import { refreshAllBusinesses } from "@/lib/gemlabSync";

// Always run fresh — never serve a cached "nothing changed".
export const dynamic = "force-dynamic";

/**
 * Triggered every 15 minutes by a cron job on the server (see DEPLOY.md,
 * "GemLab certification"). Keeps every connected business's stored GRL
 * certificates and certification requests true to the lab: re-checks linked
 * certificates in batches (POST /certificates/status), picks up changes to
 * requests (GET /submissions?updatedSince=), links the certificate when the
 * lab certifies a request, and — when a linked certificate is revoked,
 * replaced, or disappears from the lab — marks it on the item (which takes
 * it off the public pages) and notifies Owner/Admin.
 *
 * Same auth as every other cron route here: the shared CRON_TOKEN in the
 * query string, no session cookie. With no session there is no "current
 * business", so the Prisma tenant extension does nothing on this route;
 * refreshAllBusinesses() loops over connected businesses and every query
 * underneath it carries that one business's id explicitly (see the note at
 * the top of src/lib/gemlabSync.ts — two earlier cron routes in this repo
 * got exactly this wrong).
 *
 * One business's problem never costs another its refresh: a rejected key
 * flags that integration as needing attention (shown in Settings) and the
 * loop moves on; rate limits and timeouts are retried with backoff inside
 * the client and, failing that, recorded for that business only.
 *
 * The response lists outcomes by business id and nothing else — no keys, no
 * certificate numbers, no item names.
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
  if (!gemLabConnectConfigured()) {
    return NextResponse.json({ ok: true, skipped: "GEMLAB_API_BASE_URL is not configured." });
  }

  const results = await refreshAllBusinesses();
  // Certificates that sellers put on a piece by scanning the paper, without a key of the lab.
  const scanned = await refreshPrinted();
  if (results.length === 0) {
    return NextResponse.json({ ok: true, skipped: "No business has connected GemLab yet.", scanned });
  }

  return NextResponse.json({
    ok: results.every((r) => r.result.ok),
    scanned,
    businesses: results.map(({ businessId, result }) =>
      result.ok
        ? {
            businessId,
            ok: true,
            certificatesChecked: result.certificates.checked,
            certificatesChanged: result.certificates.changed,
            certificatesNoLongerValid: result.certificates.noLongerValid + result.certificates.missing,
            requestsUpdated: result.requests.changed,
            certificatesLinked: result.requests.certificatesLinked + result.certificates.replacementsLinked,
          }
        : { businessId, ok: false, reason: result.reason },
    ),
  });
}
