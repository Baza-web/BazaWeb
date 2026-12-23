import "server-only";
import type { Prisma } from "@prisma/client";
import { db, type TxClient } from "./db";
import type { SessionPayload } from "./auth";
import { branchScope } from "./rbac";
import { nextJobNumber } from "./recutMath";
import { dayInputValue } from "./custodyLabels";

/**
 * Shared plumbing for the custody actions (recutting, lab trips,
 * consignment). These actions record a physical fact — the stone left, the
 * stone came back — so, like branch transfers, they apply immediately for
 * anyone with canManageInventory instead of going through the edit-request
 * queue. Two things keep that honest: every step writes an append-only
 * movement, and nothing here runs while the item has an edit waiting for
 * approval (see assertNoPendingEdit).
 */

/** A message that is safe and useful to show to the person at the screen. */
export class CustodyError extends Error {}

export type ActionResult = { ok: true; message?: string } | { error: string };

/** Turns anything thrown inside a custody action into `{ error }` — never a raw database message. */
export function toActionError(err: unknown): { error: string } {
  if (err instanceof CustodyError) return { error: err.message };
  // ledger.ts throws plain Errors written for the user (closed period, unbalanced entry).
  if (err instanceof Error && /closed accounting period/.test(err.message)) return { error: err.message };
  console.error("custody action failed:", err);
  return { error: "Something went wrong and nothing was saved. Please try again." };
}

/** The item, only if this person may work on it (their own branch, or any branch for company-wide roles). */
export async function requireCustodyItem(session: SessionPayload, itemId: string) {
  const item = await db.inventoryItem.findFirst({ where: { id: itemId, ...branchScope(session) }, include: { branch: { select: { name: true } } } });
  if (!item) throw new CustodyError("This item isn't in your branch, or no longer exists.");
  return item;
}

/**
 * An edit request stores the values someone typed BEFORE this step. Approving
 * it afterwards would silently put the old carat weight / cost / status back
 * over what the cutter or lab step just recorded — so the step waits until
 * the request is approved or rejected.
 */
export async function assertNoPendingEdit(itemId: string) {
  const pending = await db.editRequest.findFirst({ where: { entityType: "INVENTORY", entityId: itemId, status: "PENDING" }, select: { id: true } });
  if (pending) {
    throw new CustodyError("This item has an edit waiting for approval. Approve or reject it first (Edit requests), then try again.");
  }
}

/** A <input type="date"> value → a moment on that day. Today keeps the real time so same-day steps stay in order. */
export function parseDay(value: FormDataEntryValue | null, label: string, opts: { required?: boolean } = {}): Date | null {
  const raw = String(value ?? "").trim();
  if (!raw) {
    if (opts.required) throw new CustodyError(`Enter the ${label}.`);
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new CustodyError(`The ${label} isn't a valid date.`);
  const now = new Date();
  const day = new Date(`${raw}T12:00:00.000Z`);
  if (Number.isNaN(day.getTime())) throw new CustodyError(`The ${label} isn't a valid date.`);
  return raw === dayInputValue(now) ? now : day;
}

export function assertNotFuture(date: Date, label: string) {
  if (date.getTime() > Date.now() + 36 * 3_600_000) throw new CustodyError(`The ${label} can't be in the future.`);
}

export function parseAmount(value: FormDataEntryValue | null, label: string): number | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new CustodyError(`The ${label} must be a number, 0 or more.`);
  return n;
}

export function text(value: FormDataEntryValue | null, max = 500): string | null {
  const raw = String(value ?? "").trim();
  return raw ? raw.slice(0, max) : null;
}

/** Next number in a per-business series (RC-001, LB-001 …). Call inside the transaction that creates the row. */
export async function nextRecutJobNumber(tx: TxClient): Promise<string> {
  const existing = await tx.recutJob.findMany({ select: { jobNumber: true } });
  return nextJobNumber("RC", existing.map((j) => j.jobNumber));
}

export async function nextLabTripNumber(tx: TxClient): Promise<string> {
  const existing = await tx.labTrip.findMany({ select: { tripNumber: true } });
  return nextJobNumber("LB", existing.map((t) => t.tripNumber));
}

/** True for the unique-constraint error two people get when they create the same job number at once. */
export function isUniqueClash(err: unknown) {
  return typeof err === "object" && err !== null && (err as Prisma.PrismaClientKnownRequestError).code === "P2002";
}
