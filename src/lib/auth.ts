import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db, unscopedDb } from "./db";
import type { Prisma, Role } from "@prisma/client";
import { asCurrency, type CurrencyCode } from "./currency";
import { canOpen } from "./tools";
import { ACCESS, accessNow } from "./upgradeRules";

const COOKIE_NAME = "baza_session";
const SESSION_DAYS = 14;
const PENDING_LOGIN_COOKIE_NAME = "baza_pending_login";
const PENDING_CODE_COOKIE_NAME = "baza_pending_code";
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
  /** Accounts whose phone code this login has passed, and when that code was set up (see getSession). */
  phoneCode?: PhoneCodeProof;
};

/** Staff id → the moment its phone code was switched on, in milliseconds. */
export type PhoneCodeProof = Record<string, number>;

/** A session checked against the database on this very request — what every signed-in page and action works with. */
export type ActiveSession = SessionPayload & {
  /** The currency this business keeps its books in (Business.currency), read fresh, never from the cookie. */
  currency: CurrencyCode;
  /** The single tools this business has; empty = the whole system (src/lib/tools.ts). */
  tools: string[];
  /** The one shop this person runs, and everything they may see. Null for everybody but a shopkeeper. */
  shopBrandId: string | null;
};

/** Said only to someone who has proved who they are. The platform owner switches a business off in Platform Admin → Clients. */
export function switchedOffMessage(businessNames: string[]): string {
  return `${businessNames.filter(Boolean).join(" and ") || "Your business"} can't use GemLog OS at the moment. Nothing has been deleted. Please contact us on the Help page.`;
}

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

/**
 * Everyone signed in goes through here, so this is where the phone code is
 * enforced: an account that has one is only signed in if this very login
 * passed it. Switching it on (or setting it up again) therefore signs out
 * every session from before, on every device.
 */
export async function getSession(): Promise<SessionPayload | null> {
  const session = await readSessionCookie();
  if (!session) return null;
  const ids = [session.staffId, ...(session.linkedAccounts ?? []).map((a) => a.staffId)];
  const needed = await phoneCodesOn(ids);
  const passed = (staffId: string) => !needed[staffId] || needed[staffId] === session.phoneCode?.[staffId];
  if (!passed(session.staffId)) return null;
  return { ...session, linkedAccounts: session.linkedAccounts?.filter((a) => passed(a.staffId)) };
}

/** Which of these accounts have a phone code switched on. */
export const phoneCodesOn = async (staffIds: string[]): Promise<PhoneCodeProof> =>
  Object.fromEntries((await unscopedDb.staffPhoneCode.findMany({ where: { staffId: { in: staffIds }, enabledAt: { not: null } }, select: { staffId: true, enabledAt: true } })).map((r) => [r.staffId, r.enabledAt!.getTime()]));

async function readSessionCookie(): Promise<SessionPayload | null> {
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
      phoneCode: payload.phoneCode as PhoneCodeProof | undefined,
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
export async function createPendingLoginCookie(accounts: LinkedAccount[], phoneCode: PhoneCodeProof = {}) {
  await setPendingCookie(PENDING_LOGIN_COOKIE_NAME, { accounts, phoneCode });
}

/**
 * The same, one step earlier: the password was right and the phone code is
 * still to come. Its contents have another name on purpose. Both are signed
 * with the same key, so a browser that renames one cookie to the other must
 * find nothing in it.
 */
export const createPendingCodeCookie = (accounts: LinkedAccount[]) => setPendingCookie(PENDING_CODE_COOKIE_NAME, { waitingForCode: accounts });

async function setPendingCookie(name: string, contents: Record<string, unknown>) {
  const token = await new SignJWT(contents)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PENDING_LOGIN_MINUTES}m`)
    .sign(secretKey());

  const cookieStore = await cookies();
  cookieStore.set(name, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PENDING_LOGIN_MINUTES * 60,
  });
}

async function readPendingCookie(name: string) {
  const token = (await cookies()).get(name)?.value;
  if (!token) return null;
  try {
    return (await jwtVerify(token, secretKey())).payload;
  } catch {
    return null;
  }
}

export async function getPendingLogin(): Promise<{ accounts: LinkedAccount[]; phoneCode: PhoneCodeProof } | null> {
  const payload = await readPendingCookie(PENDING_LOGIN_COOKIE_NAME);
  if (!payload?.accounts) return null;
  return { accounts: payload.accounts as LinkedAccount[], phoneCode: (payload.phoneCode as PhoneCodeProof | undefined) ?? {} };
}

export async function getAccountsWaitingForCode(): Promise<LinkedAccount[] | null> {
  return ((await readPendingCookie(PENDING_CODE_COOKIE_NAME))?.waitingForCode as LinkedAccount[] | undefined) ?? null;
}

export async function clearPendingLoginCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(PENDING_LOGIN_COOKIE_NAME);
  cookieStore.delete(PENDING_CODE_COOKIE_NAME);
}

/** After a right password (or Google): where the person goes next. The phone code comes first if any of the accounts has one. */
export async function continueSignIn(accounts: LinkedAccount[]): Promise<string> {
  if (Object.keys(await phoneCodesOn(accounts.map((a) => a.staffId))).length > 0) {
    await createPendingCodeCookie(accounts);
    return "/login/code";
  }
  return letIn(accounts);
}

/** Where someone starts once they are in. On the marketplace's own address (src/middleware.ts) that is their shop there; the whole system is at GemLog OS. */
export async function homePath({ businessId, role }: Pick<LinkedAccount, "businessId" | "role">): Promise<string> {
  if (role === "SHOPKEEPER") return SHOPKEEPER_HOME;
  if ((await headers()).get("x-gemflow-apart") !== "1") return "/dashboard";
  const business = await unscopedDb.business.findUnique({ where: { id: businessId }, select: { tools: true } });
  return business?.tools.includes("shop") ? "/my-shop" : "/inventory/marketplace";
}

/** Straight in with one account; with more, they choose the business first. */
export async function letIn(accounts: LinkedAccount[], phoneCode: PhoneCodeProof = {}): Promise<string> {
  await clearPendingLoginCookie();
  if (accounts.length === 1) {
    await createSessionCookie({ ...accounts[0], phoneCode });
    return homePath(accounts[0]);
  }
  await createPendingLoginCookie(accounts, phoneCode);
  return "/login/choose-business";
}

/**
 * Is the page (or download) being asked for part of what this business has?
 * Every signed-in page, action and export passes through the two functions
 * below. The address comes from src/middleware.ts, never from the visitor; an
 * action carries the address of the page it was sent from. (Someone who builds
 * an action by hand can name a page they do have, and so use a tool they did
 * not buy, on their own business's data only: the business in the session and
 * the role checks inside every action still hold.)
 */
async function isIncluded(tools: string[]): Promise<boolean> {
  if (tools.length === 0) return true;
  const path = (await headers()).get("x-app-path");
  if (!path) throw new Error("x-app-path is missing: src/middleware.ts did not run");
  return canOpen(tools, path);
}

/**
 * Somebody who runs one of the business's shops on the marketplace
 * (Role SHOPKEEPER, src/lib/shopInvites.ts) has a login in the same business
 * as everybody else, and must see that shop only. So the two functions below
 * turn them away unless the caller says that it knows them, and then every
 * query there must ask for `shopBrandId`. A page or action that is written
 * without a thought for them stays closed.
 */
type Knows = { shopkeeper?: boolean };
const SHOPKEEPER_HOME = "/my-shop";

const STAFF_NOW = { business: { select: { currency: true, active: true, ...ACCESS } }, shopBrand: { select: { active: true } } } as const satisfies Prisma.StaffInclude;
type StaffNow = Prisma.StaffGetPayload<{ include: typeof STAFF_NOW }>;

/** A shopkeeper whose shop is gone has nothing left to open. */
const mayComeIn = (staff: StaffNow | null): staff is StaffNow => Boolean(staff?.active && (staff.role !== "SHOPKEEPER" || (staff.shopBrandId && staff.shopBrand?.active)));

/** Role, branch and shop come from the row just read, so a change takes effect immediately instead of at the next login. */
const activeSession = (session: SessionPayload, staff: StaffNow, tools: string[]): ActiveSession => ({
  ...session,
  role: staff.role,
  roles: staff.role === "SHOPKEEPER" ? [staff.role] : effectiveRoles(staff),
  shopBrandId: staff.role === "SHOPKEEPER" ? staff.shopBrandId : null,
  branchId: staff.branchId,
  currency: asCurrency(staff.business.currency),
  tools,
});

/** For API routes: throws instead of redirecting so the caller can return 401. */
export async function requireSession({ shopkeeper = false }: Knows = {}): Promise<ActiveSession> {
  const session = await getSession();
  if (!session) {
    throw new Error("UNAUTHENTICATED");
  }
  // Guard against a stale session referencing a deactivated/deleted account. The Prisma
  // extension in db.ts reads the businessId straight from this same session cookie (see
  // src/lib/tenantContext.ts), so this lookup — and everything after it — is already
  // scoped to the business the JWT claims, with no separate "set it first" step needed.
  const staff = await db.staff.findUnique({ where: { id: session.staffId }, include: STAFF_NOW });
  if (!mayComeIn(staff) || !staff.business.active) {
    throw new Error("UNAUTHENTICATED");
  }
  const { tools } = accessNow(staff.business);
  if (staff.role === "SHOPKEEPER" ? !shopkeeper : !(await isIncluded(tools))) {
    throw new Error("NOT_INCLUDED");
  }
  return activeSession(session, staff, tools);
}

/** For pages/layouts: redirects to /login instead of throwing. */
export async function requireSessionOrRedirect({ shopkeeper = false }: Knows = {}): Promise<ActiveSession> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  const staff = await db.staff.findUnique({ where: { id: session.staffId }, include: STAFF_NOW });
  if (!mayComeIn(staff)) {
    redirect("/login");
  }
  if (!staff.business.active) {
    redirect("/login?error=" + encodeURIComponent(switchedOffMessage([session.businessName])));
  }
  if (staff.role === "SHOPKEEPER" && !shopkeeper) {
    redirect(SHOPKEEPER_HOME);
  }
  const { tools } = accessNow(staff.business);
  if (staff.role !== "SHOPKEEPER" && !(await isIncluded(tools))) {
    redirect("/not-included");
  }
  return activeSession(session, staff, tools);
}
