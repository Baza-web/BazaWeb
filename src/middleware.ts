import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { MARKET_PAGES, isOsPage } from "@/lib/addresses";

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
 * MARKET_HOST, e.g. marketplace.baza-boutique.com: GemLog Marketplace, where the
 * public buys. "/" there is the marketplace (src/app/page.tsx). Its own pages
 * exist only there, and a seller's shop and orders are there as well
 * (src/lib/addresses.ts).
 *
 * GEMFLOW_HOME_HOST, e.g. gemlog.baza-boutique.com: GemLog OS, the traders'
 * system, with its own front page at "/". While MARKET_HOST is unset, this
 * address is the marketplace too, as it was before the two were separated.
 */
const same = (host: string | null, set: string | undefined) => Boolean(set?.trim() && host && host.split(":")[0].toLowerCase() === set.trim().toLowerCase());

/**
 * When a form's answer is another page (redirect() in a server action), Next.js
 * fetches that page from itself, at an internal address: the address the
 * visitor is on would be lost, and a seller who signs in at the marketplace
 * would be shown the system's menu. So the address goes along with the request,
 * under a mark made new every time the app starts, which nobody else can write.
 */
const MARK = crypto.randomUUID();
function visited(request: NextRequest): { host: string | null; fromApp: boolean } {
  const [mark, host] = request.headers.get("x-app-host")?.split(" ") ?? [];
  return mark === MARK && host ? { host, fromApp: true } : { host: request.headers.get("host"), fromApp: false };
}

/** The same page at the platform's other address. Only for pages that are read: a form is answered where it was sent. */
function at(request: NextRequest, hostname: string, path = request.nextUrl.pathname + request.nextUrl.search): URL {
  const secure = request.headers.get("x-forwarded-proto")?.split(",")[0] === "https";
  const to = new URL(path, `${secure ? "https" : request.nextUrl.protocol.replace(":", "")}://${visited(request).host}`);
  to.hostname = hostname;
  return to;
}
const isRead = (request: NextRequest) => request.method === "GET" || request.method === "HEAD";

/** Links to the marketplace that were sent round while it was still at the GemLog OS address keep working. */
function movedToMarket(request: NextRequest): URL | null {
  const { pathname, search } = request.nextUrl;
  const aSearch = pathname === "/" && /[?&](q|category|colour|all)=/.test(search);
  return isRead(request) && (MARKET_PAGES.test(pathname) || aSearch) ? at(request, process.env.MARKET_HOST!.trim()) : null;
}

/** The marketplace has shops and pieces, and the pages of a seller's shop. The system itself, and what explains it, is at GemLog OS. */
function movedToOs(request: NextRequest): URL | null {
  const { pathname } = request.nextUrl;
  if (!isRead(request) || !isOsPage(pathname)) return null;
  if (pathname === "/dashboard") return at(request, process.env.MARKET_HOST!.trim(), "/my-shop"); // where signing in leads
  return at(request, process.env.GEMFLOW_HOME_HOST!.trim());
}

export function middleware(request: NextRequest) {
  const { host, fromApp } = visited(request);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-app-host", `${MARK} ${host ?? ""}`);
  // A page at the other address can't be put inside this one: an empty answer makes the visitor's own browser go there.
  const move = (to: URL) => (fromApp ? new NextResponse(null) : NextResponse.redirect(to, 307));
  // Only this file may say which address was visited; a visitor sending these themselves is ignored.
  requestHeaders.delete("x-tenant-slug");
  requestHeaders.delete("x-gemflow-home");
  requestHeaders.delete("x-gemflow-os");
  requestHeaders.delete("x-gemflow-apart");
  // Which page was asked for: what a business with only some tools is checked against (src/lib/auth.ts).
  requestHeaders.set("x-app-path", request.nextUrl.pathname);

  const tenantSlug = tenantSlugFromHost(host);
  if (tenantSlug) requestHeaders.set("x-tenant-slug", tenantSlug);
  const market = process.env.MARKET_HOST?.trim() || process.env.GEMFLOW_HOME_HOST;
  if (same(host, market)) {
    requestHeaders.set("x-gemflow-home", "1");
    if (process.env.GEMFLOW_HOME_HOST?.trim() && !same(host, process.env.GEMFLOW_HOME_HOST)) {
      const to = movedToOs(request);
      if (to) return move(to);
      requestHeaders.set("x-gemflow-apart", "1");
    }
  } else if (same(host, process.env.GEMFLOW_HOME_HOST)) {
    const to = movedToMarket(request);
    if (to) return move(to);
    requestHeaders.set("x-gemflow-os", "1");
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
