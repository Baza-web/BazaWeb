import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";
import type { Role } from "@prisma/client";

const COOKIE_NAME = "baza_session";
const SESSION_DAYS = 14;
const PENDING_LOGIN_COOKIE_NAME = "baza_pending_login";
const PENDING_LOGIN_MINUTES = 5;

function secretKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET environment variable is not set");
  }
  return new TextEncoder().encode(secret);
}

/**
 * One staff identity in one business — the same real person can hold a
 * separate one of these (own role, own password) in more than one business.
 * Both the active session and the pending-login/switcher list are made of
 * these.
 */
export type LinkedAccount = {
  staffId: string;
  businessId: string;
  businessName: string;
  name: string;
  email: string;
  role: Role;
  roles: Role[];
  branchId: string | null;
};

export type SessionPayload = LinkedAccount & {
  /**
   * Every account (across businesses) this login proved the password for —
   * only set when there's more than one, and only ever populated from a
   * verified login/OAuth result, never guessed. Lets the business switcher
   * jump between them without re-entering a password. Absent/undefined means
   * "just the one account," which is the overwhelming common case.
   */
  linkedAccounts?: LinkedAccount[];
};

function effectiveRoles(staff: { role: Role; additionalRoles: Role[] }): Role[] {
  return Array.from(new Set([staff.role, ...staff.additionalRoles]));
}

/** Builds the switcher/pending-login entry for a Staff row already joined with its Business. */
export function toLinkedAccount(staff: {
  id: string;
  businessId: string;
  business: { name: string };
  name: string;
  email: string;
  role: Role;
  additionalRoles: Role[];
  branchId: string | null;
}): LinkedAccount {
  return {
    staffId: staff.id,
    businessId: staff.businessId,
    businessName: staff.business.name,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    roles: effectiveRoles(staff),
    branchId: staff.branchId,
  };
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSessionCookie(payload: SessionPayload) {
  const token = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secretKey());

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secretKey());
    const role = payload.role as Role;
    const businessId = payload.businessId as string | undefined;
    if (!businessId) return null;
    return {
      staffId: payload.staffId as string,
      name: payload.name as string,
      email: payload.email as string,
      role,
      roles: (payload.roles as Role[] | undefined) ?? [role],
      branchId: (payload.branchId as string | null) ?? null,
      businessId,
      businessName: (payload.businessName as string | undefined) ?? "",
      linkedAccounts: payload.linkedAccounts as LinkedAccount[] | undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Stashes every password-verified business a login/OAuth attempt matched,
 * for the few seconds between "which business?" being shown and answered.
 * Short-lived and separate from the real session cookie — it carries no
 * authority on its own beyond "this email's password was just verified for
 * these specific accounts."
 */
export async function createPendingLoginCookie(accounts: LinkedAccount[]) {
  const token = await new SignJWT({ accounts })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PENDING_LOGIN_MINUTES}m`)
    .sign(secretKey());

  const cookieStore = await cookies();
  cookieStore.set(PENDING_LOGIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PENDING_LOGIN_MINUTES * 60,
  });
}

export async function getPendingLoginAccounts(): Promise<LinkedAccount[] | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PENDING_LOGIN_COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return (payload.accounts as LinkedAccount[] | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function clearPendingLoginCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(PENDING_LOGIN_COOKIE_NAME);
}

/** For API routes: throws instead of redirecting so the caller can return 401. */
export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    throw new Error("UNAUTHENTICATED");
  }
  // Guard against a stale session referencing a deactivated/deleted account. The Prisma
  // extension in db.ts reads the businessId straight from this same session cookie (see
  // src/lib/tenantContext.ts), so this lookup — and everything after it — is already
  // scoped to the business the JWT claims, with no separate "set it first" step needed.
  const staff = await db.staff.findUnique({ where: { id: session.staffId } });
  if (!staff || !staff.active || staff.businessId !== session.businessId) {
    throw new Error("UNAUTHENTICATED");
  }
  // Refresh role/roles/branch from the row we already fetched, so a role grant or branch
  // move takes effect immediately instead of waiting for the next login.
  const refreshed: SessionPayload = { ...session, role: staff.role, roles: effectiveRoles(staff), branchId: staff.branchId };
  // Every API route and server action that uses requireSession inherits this
  // tenant binding. The staff lookup above is already Prisma-tenant-scoped;
  // this explicit equality check prevents a mismatched staff/tenant identity.
  let cookieTenantId: string;
  try {
    cookieTenantId = await requireCurrentBusinessId();
  } catch {
    throw new Error("UNAUTHENTICATED");
  }
  if (cookieTenantId !== refreshed.businessId) {
    throw new Error("UNAUTHENTICATED");
  }
  return refreshed;
}

/**
 * Zero-trust API gate: validates the signed session, confirms the staff account
 * is still active, and independently verifies that the cookie-derived tenant
 * matches the tenant carried by the refreshed session. Use this for protected
 * tenant-owned API routes; public/webhook routes must use their own verified
 * tenant-resolution contract instead.
 */
export async function requireTenantSession(): Promise<SessionPayload> {
  const session = await requireSession();
  let tenantId: string;
  try {
    tenantId = await requireCurrentBusinessId();
  } catch {
    throw new Error("UNAUTHENTICATED");
  }
  if (tenantId !== session.businessId) {
    throw new Error("UNAUTHENTICATED");
  }
  return session;
}

/** For pages/layouts: redirects to /login instead of throwing. */
export async function requireSessionOrRedirect(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  const staff = await db.staff.findUnique({ where: { id: session.staffId } });
  if (!staff || !staff.active || staff.businessId !== session.businessId) {
    redirect("/login");
  }
  let cookieTenantId: string;
  try {
    cookieTenantId = await requireCurrentBusinessId();
  } catch {
    redirect("/login");
  }
  if (cookieTenantId !== session.businessId) {
    redirect("/login");
  }
  return { ...session, role: staff.role, roles: effectiveRoles(staff), branchId: staff.branchId };
}
