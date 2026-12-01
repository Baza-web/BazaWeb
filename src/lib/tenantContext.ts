import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";

const COOKIE_NAME = "baza_session";

function secretKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET environment variable is not set");
  }
  return new TextEncoder().encode(secret);
}

/**
 * Reads the businessId straight from the session cookie on every call,
 * memoized per request via React's `cache()` — no ambient/global state.
 *
 * This was originally built on `AsyncLocalStorage` (set once per request via
 * an `enterWith` call in src/lib/auth.ts, read implicitly everywhere else).
 * That turned out to be unreliable in this Next.js App Router setup:
 * confirmed empirically (via direct logging) that a value set with
 * `enterWith` does not survive even a single `await` later in the very same
 * Server Component function — Next's own request/render machinery re-wraps
 * continuations in ways that silently drop it, every time, not just under
 * concurrent load. Since the Prisma extension in db.ts treats "no tenant
 * context" as "run this query unscoped" (not an error) for reads/updates/
 * deletes, that failure mode is worse than a crash: it's a silent
 * cross-tenant leak once a second business exists.
 *
 * `cookies()` is Next's own request-scoped primitive (not user-land
 * AsyncLocalStorage) and is guaranteed to resolve correctly per request in
 * Server Components, Server Actions, and Route Handlers alike, so this reads
 * and verifies the JWT directly instead of trusting anything set earlier in
 * the request's execution.
 *
 * Unauthenticated flows with no session cookie (the WhatsApp webhook, the
 * public QR scan page) resolve their own business explicitly from their own
 * data (a WhatsApp number, a scanned code) and should NOT call this — they
 * pass that businessId directly to every query themselves rather than
 * relying on the Prisma extension's automatic scoping, which only this
 * cookie-derived value feeds.
 */
const readBusinessIdFromCookie = cache(async (): Promise<string | null> => {
  try {
    const store = await cookies();
    const token = store.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, secretKey());
    return (payload.businessId as string | undefined) ?? null;
  } catch {
    return null;
  }
});

export async function getCurrentBusinessId(): Promise<string | null> {
  return readBusinessIdFromCookie();
}

/** Same as getCurrentBusinessId, but throws if no session cookie (or no businessId claim) was found — fail loud rather than silently scoping a query to "no tenant" (which the Prisma extension treats as "match nothing" for creates and "match everything" for reads, neither of which is ever correct here). */
export async function requireCurrentBusinessId(): Promise<string> {
  const id = await getCurrentBusinessId();
  if (!id) {
    throw new Error(
      "No tenant context available — this code path has no valid session cookie to read a businessId from. " +
        "If this is meant to be an unauthenticated flow with its own tenant resolution, use that business's id directly instead of calling requireCurrentBusinessId().",
    );
  }
  return id;
}
