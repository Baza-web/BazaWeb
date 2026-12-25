import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Tenant-subdomain hint for the login flow. e.g. with
 * TENANT_SUBDOMAIN_SUFFIX=".gemflow.baza-boutique.com", a visit to
 * maisondor.gemflow.baza-boutique.com extracts "maisondor" and forwards it
 * as a request header — middleware runs on the Edge runtime and can't query
 * Postgres, so it only ever passes along the raw slug; the login page is the
 * one that looks it up against a real Business, ignoring it entirely if
 * nothing matches. Unset in dev/single-tenant deployments, where this is a
 * no-op.
 */
function tenantSlugFromHost(host: string | null): string | null {
  const suffix = process.env.TENANT_SUBDOMAIN_SUFFIX;
  if (!suffix || !host) return null;
  const hostname = host.split(":")[0].toLowerCase();
  if (!hostname.endsWith(suffix)) return null;
  const slug = hostname.slice(0, -suffix.length);
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  return slug;
}

/**
 * The platform's two addresses, both exact hostnames (no tenant has them).
 *
 * MARKET_HOST, e.g. mpgem.baza-boutique.com: GemLog Marketplace, where the
 * public buys. "/" there is the marketplace (src/app/page.tsx), and /listing,
 * /shops, /favourites, /buy and /my-orders exist only there.
 *
 * GEMFLOW_HOME_HOST, e.g. gemlog.baza-boutique.com: GemLog OS, the traders'
 * system, with its own front page at "/". While MARKET_HOST is unset, this
 * address is the marketplace too, as it was before the two were separated.
 */
const same = (host: string | null, set: string | undefined) => Boolean(set?.trim() && host && host.split(":")[0].toLowerCase() === set.trim().toLowerCase());
const MARKET_PAGES = /^\/(listing|shops|favourites|buy|my-orders|open-shop)(\/|$)/;

/** Links to the marketplace that were sent round while it was still at the GemLog OS address keep working. */
function movedToMarket(request: NextRequest): URL | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname, search } = request.nextUrl;
  const aSearch = pathname === "/" && /[?&](q|category|colour|all)=/.test(search);
  if (!MARKET_PAGES.test(pathname) && !aSearch) return null;
  const to = new URL(pathname + search, `${request.headers.get("x-forwarded-proto")?.split(",")[0] === "https" ? "https" : request.nextUrl.protocol.replace(":", "")}://${request.headers.get("host")}`);
  to.hostname = process.env.MARKET_HOST!.trim();
  return to;
}

export function middleware(request: NextRequest) {
  const host = request.headers.get("host");
  const requestHeaders = new Headers(request.headers);
  // Only this file may say which address was visited; a visitor sending these themselves is ignored.
  requestHeaders.delete("x-tenant-slug");
  requestHeaders.delete("x-gemflow-home");
  requestHeaders.delete("x-gemflow-os");
  // Which page was asked for: what a business with only some tools is checked against (src/lib/auth.ts).
  requestHeaders.set("x-app-path", request.nextUrl.pathname);

  const tenantSlug = tenantSlugFromHost(host);
  if (tenantSlug) requestHeaders.set("x-tenant-slug", tenantSlug);
  const market = process.env.MARKET_HOST?.trim() || process.env.GEMFLOW_HOME_HOST;
  if (same(host, market)) requestHeaders.set("x-gemflow-home", "1");
  else if (same(host, process.env.GEMFLOW_HOME_HOST)) {
    const to = movedToMarket(request);
    if (to) return NextResponse.redirect(to, 307);
    requestHeaders.set("x-gemflow-os", "1");
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
