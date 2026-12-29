import "server-only";
import { cache } from "react";
import { requireSessionOrRedirect, type SessionPayload } from "./auth";
import { unscopedDb } from "./db";
import { COLLEAGUES } from "./rbac";

/**
 * The person who runs this whole deployment, not any one business's Owner —
 * e.g. the one creating businesses via /api/provision-business and deciding
 * who gets a free subscription. Deliberately NOT a Role on a Staff row: a
 * Role is tenant-scoped data (one business's own staff), and this check has
 * to work the same regardless of which business the person is currently
 * logged into. Backed by an env var instead.
 *
 * The e-mail address alone proves nothing: every business can create staff
 * with any address and choose the password. So the login must also have proved
 * the password of that address's account in the deployment's FIRST business,
 * the platform owner's own. Someone with accounts in several businesses proves
 * them together at sign-in (linkedAccounts), so it works from any of them. A
 * shop login (src/lib/shopInvites.ts) proves nothing here: whoever has the link
 * chooses its e-mail address.
 */
export function platformSuperadminEmails(): string[] {
  return (process.env.PLATFORM_SUPERADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** The business this deployment started with: the platform owner's own. */
export const firstBusiness = cache(() => unscopedDb.business.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, logoUrl: true } }));
export const firstBusinessId = async (): Promise<string | null> => (await firstBusiness())?.id ?? null;

export async function isPlatformSuperadmin(session: SessionPayload): Promise<boolean> {
  return (await platformSuperadminAccount(session)) !== null;
}

/** This login's own account in the first business, the one that makes it the platform owner. Null for everybody else. */
export async function platformSuperadminAccount(session: SessionPayload): Promise<string | null> {
  const emails = platformSuperadminEmails();
  if (!emails.includes(session.email.toLowerCase())) return null;
  const businessId = await firstBusinessId();
  if (!businessId) return null;
  const proven = [session.staffId, ...(session.linkedAccounts ?? []).map((a) => a.staffId)];
  const accounts = await unscopedDb.staff.findMany({ where: { id: { in: proven }, businessId, active: true, ...COLLEAGUES }, select: { id: true, email: true } });
  return accounts.find((a) => emails.includes(a.email.toLowerCase()))?.id ?? null;
}

/** The accounts to tell when something needs the platform owner: the admin addresses' own accounts in the first business. */
export async function platformSuperadminStaffIds(): Promise<string[]> {
  const emails = platformSuperadminEmails();
  const first = await unscopedDb.business.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!first || emails.length === 0) return [];
  const staff = await unscopedDb.staff.findMany({ where: { businessId: first.id, active: true, ...COLLEAGUES }, select: { id: true, email: true } });
  return staff.filter((s) => emails.includes(s.email.toLowerCase())).map((s) => s.id);
}

/** Throws/redirects the same way other auth helpers do — never trust a page-level check alone. */
export async function requirePlatformSuperadmin(): Promise<SessionPayload> {
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) {
    throw new Error("Forbidden");
  }
  return session;
}
