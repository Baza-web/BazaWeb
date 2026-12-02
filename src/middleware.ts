import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Modules temporarily hidden from the nav (owner request) — blocked here too,
 * since a hidden nav entry alone isn't access control; staff could otherwise
 * still reach the page by typing the URL. Remove an entry (and its matching
 * nav item in layout.tsx) to bring that module back.
 */
const TEMPORARILY_DISABLED_PREFIXES = ["/whatsapp-orders"];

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
 * The platform's own marketing home — e.g. GEMFLOW_HOME_HOST=gemflow.baza-boutique.com,
 * an exact hostname (not a wildcard under TENANT_SUBDOMAIN_SUFFIX — no tenant
 * is named "gemflow" itself). Visiting "/" there shows a real landing page
 * (src/app/page.tsx) instead of the usual redirect to /login or /dashboard.
 * Unset in deployments that don't run a separate platform marketing site.
 */
function isGemflowHome(host: string | null): boolean {
  const home = process.env.GEMFLOW_HOME_HOST;
  if (!home || !host) return false;
  return host.split(":")[0].toLowerCase() === home.toLowerCase();
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const disabled = TEMPORARILY_DISABLED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (disabled) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  const host = request.headers.get("host");
  const requestHeaders = new Headers(request.headers);
  let changed = false;

  const tenantSlug = tenantSlugFromHost(host);
  if (tenantSlug) {
    requestHeaders.set("x-tenant-slug", tenantSlug);
    changed = true;
  }

  if (isGemflowHome(host)) {
    requestHeaders.set("x-gemflow-home", "1");
    changed = true;
  }

  return changed ? NextResponse.next({ request: { headers: requestHeaders } }) : NextResponse.next();
}

export const config = {
  matcher: ["/whatsapp-orders/:path*", "/", "/login", "/login/:path*", "/shop", "/shop/:path*"],
};
