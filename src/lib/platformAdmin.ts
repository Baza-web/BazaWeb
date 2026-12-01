import "server-only";
import { requireSessionOrRedirect, type SessionPayload } from "./auth";

/**
 * The person who runs this whole deployment, not any one business's Owner —
 * e.g. the one creating businesses via /api/provision-business and deciding
 * who gets a free subscription. Deliberately NOT a Role on a Staff row: a
 * Role is tenant-scoped data (one business's own staff), and this check has
 * to work the same regardless of which business the person is currently
 * logged into. Backed by an env var instead, checked against whichever
 * business's session they're logged into right now — they still need an
 * ordinary Staff login somewhere, this just additionally trusts that email.
 */
function platformSuperadminEmails(): string[] {
  return (process.env.PLATFORM_SUPERADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isPlatformSuperadmin(email: string): boolean {
  return platformSuperadminEmails().includes(email.toLowerCase());
}

/** Throws/redirects the same way other auth helpers do — never trust a page-level check alone. */
export async function requirePlatformSuperadmin(): Promise<SessionPayload> {
  const session = await requireSessionOrRedirect();
  if (!isPlatformSuperadmin(session.email)) {
    throw new Error("Forbidden");
  }
  return session;
}
