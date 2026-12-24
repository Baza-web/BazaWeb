import "server-only";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { PhoneCodeProof } from "./auth";
import { unscopedDb } from "./db";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { newSecret, stepOfCode, toBase32 } from "./totp";

/**
 * The phone code: a second step at sign-in. It belongs to a person's staff
 * account; someone with accounts in several businesses switches it on for all
 * the accounts this login has proved. auth.ts (getSession) enforces it.
 *
 * StaffPhoneCode has no businessId, so everything here uses unscopedDb. Every
 * staff id passed in must come from a sign-in or a session, never from a request.
 */
const MAX_WRONG = 5;
const LOCK_MINUTES = 15;
const RECOVERY_CODES = 8;

export const WRONG_CODE = "That code isn't right, or it was already used. Wait for the next one and try again.";
export const tooManyCodes = (minutes: number) => `Too many wrong codes. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;

const hash = (code: string) => crypto.createHash("sha256").update(code).digest("hex");
/** Recovery codes are read from paper: spaces, dashes and small letters don't matter. */
const plain = (typed: string) => typed.replace(/[^0-9a-z]/gi, "").toUpperCase();

/** A moment as the database keeps it, whatever time zone its connection is set to. */
const utc = (at: Date) => Prisma.sql`(${at}::timestamptz AT TIME ZONE 'UTC')`;

function newRecoveryCodes() {
  const codes = Array.from({ length: RECOVERY_CODES }, () => toBase32(crypto.randomBytes(8)).slice(0, 12));
  return { hashes: codes.map(hash), shown: codes.map((c) => c.match(/.{4}/g)!.join("-")) };
}

export async function phoneCodeState(staffId: string): Promise<{ on: boolean; since: Date | null; recoveryLeft: number }> {
  const row = await unscopedDb.staffPhoneCode.findUnique({ where: { staffId } });
  return { on: Boolean(row?.enabledAt), since: row?.enabledAt ?? null, recoveryLeft: row?.recoveryHashes.length ?? 0 };
}

/** A fresh secret for the accounts that have no code yet. Nothing changes at sign-in until confirmPhoneCode(). Null: already on. */
export async function beginPhoneCode(staffId: string, linked: string[]): Promise<string | null> {
  const secret = newSecret();
  return unscopedDb.$transaction(async (tx) => {
    const on = (await tx.staffPhoneCode.findMany({ where: { staffId: { in: [staffId, ...linked] }, enabledAt: { not: null } } })).map((r) => r.staffId);
    if (on.includes(staffId)) return null;
    const ids = [...new Set([staffId, ...linked])].filter((id) => !on.includes(id));
    await tx.staffPhoneCode.deleteMany({ where: { staffId: { in: ids }, enabledAt: null } });
    await tx.staffPhoneCode.createMany({ data: ids.map((id) => ({ staffId: id, encryptedSecret: encryptToken(secret) })) });
    return secret;
  });
}

/** Switches it on once the phone shows a right code. The recovery codes are returned this one time. */
export async function confirmPhoneCode(staffId: string, linked: string[], typed: string): Promise<{ recovery: string[]; proof: PhoneCodeProof } | null> {
  const rows = await unscopedDb.staffPhoneCode.findMany({ where: { staffId: { in: [staffId, ...linked] }, enabledAt: null } });
  const mine = rows.find((r) => r.staffId === staffId);
  if (!mine) return null;
  const secret = decryptToken(mine.encryptedSecret);
  const step = stepOfCode(secret, typed.replace(/\s/g, ""), Date.now());
  if (step === null) return null;
  const { hashes, shown } = newRecoveryCodes();
  const enabledAt = new Date();
  const ids = rows.filter((r) => decryptToken(r.encryptedSecret) === secret).map((r) => r.staffId);
  await unscopedDb.staffPhoneCode.updateMany({ where: { staffId: { in: ids }, enabledAt: null }, data: { enabledAt, lastStep: step, recoveryHashes: hashes, failedAttempts: 0, lockedUntil: null } });
  return { recovery: shown, proof: Object.fromEntries(ids.map((id) => [id, enabledAt.getTime()])) };
}

/** Checks one typed code, from the phone or from paper, against each account that needs one. Works once per account. */
export async function checkPhoneCode(staffIds: string[], typed: string): Promise<{ needed: string[]; passed: PhoneCodeProof; waitMinutes: number }> {
  const rows = await unscopedDb.staffPhoneCode.findMany({ where: { staffId: { in: staffIds }, enabledAt: { not: null } } });
  const passed: PhoneCodeProof = {};
  let wait = 0;
  for (const row of rows) {
    // The try is counted before the code is looked at, in one statement, so many tries at once can't slip past the limit.
    const now = new Date();
    const lockUntil = new Date(now.getTime() + LOCK_MINUTES * 60_000);
    const count = Prisma.sql`(CASE WHEN "lockedUntil" IS NULL THEN "failedAttempts" + 1 ELSE 1 END)`;
    const counted = await unscopedDb.$executeRaw`
      UPDATE "StaffPhoneCode" SET "failedAttempts" = ${count}, "lockedUntil" = CASE WHEN ${count} >= ${MAX_WRONG} THEN ${utc(lockUntil)} ELSE NULL END
      WHERE "staffId" = ${row.staffId} AND "enabledAt" IS NOT NULL AND ("lockedUntil" IS NULL OR "lockedUntil" <= ${utc(now)})`;
    if (!counted) {
      const until = (await unscopedDb.staffPhoneCode.findUnique({ where: { staffId: row.staffId } }))?.lockedUntil;
      wait = Math.max(wait, until ? Math.ceil((until.getTime() - now.getTime()) / 60_000) : 0);
      continue;
    }
    if (await useCode(row, typed)) passed[row.staffId] = row.enabledAt!.getTime();
  }
  return { needed: rows.map((r) => r.staffId), passed, waitMinutes: Object.keys(passed).length ? 0 : wait };
}

/** After AUTH_SECRET is changed the secret can't be read any more. The recovery codes still work then. */
function stepInSecret(encryptedSecret: string, code: string): number | null {
  try {
    return stepOfCode(decryptToken(encryptedSecret), code, Date.now());
  } catch {
    console.error("A phone code secret can't be read. Was AUTH_SECRET changed?");
    return null;
  }
}

async function useCode(row: { staffId: string; encryptedSecret: string }, typed: string): Promise<boolean> {
  const code = plain(typed);
  const step = stepInSecret(row.encryptedSecret, code);
  if (step !== null) {
    const { count } = await unscopedDb.staffPhoneCode.updateMany({ where: { staffId: row.staffId, lastStep: { lt: step } }, data: { lastStep: step, failedAttempts: 0, lockedUntil: null } });
    return count === 1;
  }
  if (code.length !== 12) return false;
  return (await unscopedDb.$executeRaw`
    UPDATE "StaffPhoneCode" SET "recoveryHashes" = array_remove("recoveryHashes", ${hash(code)}), "failedAttempts" = 0, "lockedUntil" = NULL
    WHERE "staffId" = ${row.staffId} AND ${hash(code)} = ANY("recoveryHashes")`) === 1;
}

/** New paper codes; the ones before stop working. */
export async function replaceRecoveryCodes(staffIds: string[]): Promise<string[]> {
  const { hashes, shown } = newRecoveryCodes();
  await unscopedDb.staffPhoneCode.updateMany({ where: { staffId: { in: staffIds }, enabledAt: { not: null } }, data: { recoveryHashes: hashes } });
  return shown;
}

/** One login goes off with it: it is only for someone with a phone code. */
export async function removePhoneCode(staffIds: string[]): Promise<void> {
  await unscopedDb.$transaction([
    unscopedDb.staffPhoneCode.deleteMany({ where: { staffId: { in: staffIds } } }),
    unscopedDb.platformConnection.updateMany({ where: { ownerStaffId: { in: staffIds } }, data: { ownerStaffId: null } }),
  ]);
}
