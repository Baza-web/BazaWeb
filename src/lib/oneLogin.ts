import "server-only";
import crypto from "node:crypto";
import { logActivity } from "./activityLog";
import { phoneCodesOn, type SessionPayload } from "./auth";
import { hash } from "./clientAccess";
import { clientSystem } from "./clientSystems";
import { unscopedDb } from "./db";
import { externalAppUrl } from "./externalApp";
import { platformSuperadminAccount, platformSuperadminStaffIds } from "./platformAdmin";
import { OWNER_SIGN_IN } from "./saasSystems";

/**
 * One login: the platform owner goes from here into another system without
 * its password. The whole exchange is in docs/one-login.md.
 *
 * Only for the platform owner, only with a phone code this very login has
 * passed, and only into a system where that same account switched it on. No
 * tenant data, so it uses unscopedDb.
 */
const PASS_SECONDS = 60;

/** Real money is behind the Trading Lab, so it isn't here and must not be added. */
const ADDRESS: Record<string, () => string | undefined> = {
  "content-engine": () => process.env.CONTENT_ENGINE_URL,
  "ceylon-tea": () => process.env.TEA_ERP_URL,
};
const systemPage = (system: string, path: string) => {
  const address = externalAppUrl(ADDRESS[system]?.());
  return address && new URL(path, address);
};

export const hasOneLogin = (system: string) => systemPage(system, "/") !== null;

/** The systems this person goes into with one login. */
export async function oneLoginSystems(session: SessionPayload): Promise<Set<string>> {
  const me = await platformSuperadminAccount(session);
  if (!me) return new Set();
  const on = await unscopedDb.platformConnection.findMany({ where: { ownerStaffId: me }, select: { system: true } });
  return new Set(on.map((c) => c.system).filter(hasOneLogin));
}

export async function setOneLogin(session: SessionPayload, system: string, on: boolean): Promise<{ error?: string }> {
  const me = await platformSuperadminAccount(session);
  if (!me || !hasOneLogin(system)) return { error: "One login isn't available for that system." };
  if (on) {
    if (!(await phoneCodesOn([me]))[me]) return { error: "Switch on your phone code first, in Your account." };
    if (!(await isReady(system))) return { error: `${clientSystem(system)?.label} isn't ready for this yet. It needs its latest version, and the connection key in its settings.` };
  }
  const { count } = await unscopedDb.platformConnection.updateMany({ where: { system }, data: { ownerStaffId: on ? me : null } });
  if (!count) return { error: "Make a connection key for it first." };
  await unscopedDb.oneLoginPass.deleteMany({ where: { system } });
  await note(session, system, on ? "Switched on one login for" : "Switched off one login for");
  return {};
}

const note = (session: SessionPayload, system: string, did: string) =>
  logActivity(session, { action: "ONE_LOGIN", entityType: "PlatformConnection", entityId: system, entityLabel: clientSystem(system)?.label ?? system, summary: `${did} ${clientSystem(system)?.label ?? system}` });

/** A system that can do it answers its start page by sending the browser back here. Asked before the menu link changes, so it never leads nowhere. */
async function isReady(system: string): Promise<boolean> {
  try {
    const answer = await fetch(systemPage(system, OWNER_SIGN_IN)!, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    const next = answer.headers.get("location");
    return next !== null && new URL(next).pathname === `/sign-in-to/${system}`;
  } catch {
    return false;
  }
}

export type Refused = "not-owner" | "no-phone-code" | "off" | "bad-request";

/** Step 2: a pass for this browser, and the one fixed address it may be taken to. */
export async function makePass(session: SessionPayload, system: string, challenge: string | null): Promise<{ to: URL } | { refused: Refused }> {
  const me = await platformSuperadminAccount(session);
  if (!me) return { refused: "not-owner" };
  const to = systemPage(system, `${OWNER_SIGN_IN}/done`);
  if (!to || !challenge || !/^[0-9a-f]{64}$/.test(challenge)) return { refused: "bad-request" };
  // getSession() has already dropped every account whose phone code this login didn't pass.
  if (!(await phoneCodesOn([me]))[me]) return { refused: "no-phone-code" };
  const connection = await unscopedDb.platformConnection.findUnique({ where: { system } });
  if (connection?.ownerStaffId !== me) return { refused: "off" };

  const code = crypto.randomBytes(32).toString("base64url");
  await unscopedDb.oneLoginPass.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await unscopedDb.oneLoginPass.create({ data: { codeHash: hash(code), system, staffId: me, challenge, expiresAt: new Date(Date.now() + PASS_SECONDS * 1000) } });
  await note(session, system, "Went with one login to");
  to.searchParams.set("code", code);
  return { to };
}

/** Step 4: the system itself brings the pass back, with its connection key. Null: wrong key. */
export async function takePass(key: string, code: unknown, verifier: unknown): Promise<{ ok: true; email: string; name: string } | { ok: false } | null> {
  const connection = await unscopedDb.platformConnection.findUnique({ where: { keyHash: hash(key) } });
  if (!connection) return null;
  if (typeof code !== "string" || typeof verifier !== "string" || code.length > 200 || verifier.length > 200) return { ok: false };

  const pass = await unscopedDb.oneLoginPass.findFirst({ where: { codeHash: hash(code), system: connection.system }, include: { staff: { select: { email: true, name: true } } } });
  if (!pass) return { ok: false };
  // Spent before anything else is looked at: only one of two askers gets a row, and a wrong try uses it up.
  const { count } = await unscopedDb.oneLoginPass.deleteMany({ where: { codeHash: pass.codeHash } });
  const good =
    count === 1 &&
    pass.expiresAt > new Date() &&
    pass.challenge === hash(verifier) &&
    connection.ownerStaffId === pass.staffId &&
    (await platformSuperadminStaffIds()).includes(pass.staffId) &&
    Boolean((await phoneCodesOn([pass.staffId]))[pass.staffId]);
  if (!good) return { ok: false };
  await unscopedDb.platformConnection.update({ where: { system: connection.system }, data: { ownerLastAt: new Date() } });
  return { ok: true, email: pass.staff.email, name: pass.staff.name };
}
