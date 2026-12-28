import "server-only";
import { requireSessionOrRedirect, type SessionPayload } from "./auth";
import { db } from "./db";
import { matchesPlatformPrincipal } from "./platformPrincipalPolicy";

/**
 * Deployment-wide authority belongs only to exact operator-designated Staff
 * rows in operator-controlled businesses. Email is tenant-local and mutable;
 * matching an email in another business cannot establish this authority.
 * A missing/malformed tuple configuration deliberately disables access.
 */
export async function isPlatformSuperadmin(session: Pick<SessionPayload, "businessId" | "staffId">): Promise<boolean> {
  if (!matchesPlatformPrincipal(process.env.PLATFORM_SUPERADMIN_PRINCIPALS, session)) return false;
  // Explicitly check current Staff row and identity pair as well as the
  // authentication helper's active-session check. No email-based fallback.
  const staff = await db.staff.findFirst({
    where: { id: session.staffId, businessId: session.businessId, active: true, deletedAt: null },
    select: { id: true },
  });
  return staff !== null;
}

/** Every deployment-wide mutation must call this before any input processing or write. */
export async function requirePlatformSuperadmin(): Promise<SessionPayload> {
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) throw new Error("Forbidden");
  return session;
}
