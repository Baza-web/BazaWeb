"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { postJournalEntry } from "@/lib/ledger";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { formatMoney } from "@/lib/utils";
import { nextAccountCode, OPENING_REFERENCE, OPENING_TYPES, planOpening, type OpeningType, type TypedRow } from "@/lib/openingBalances";
import type { FieldFormResult } from "@/components/FieldForm";

const HERE = "/accounting/opening-balances";
const DENIED = { error: "You don't have access to this page." };

/** The accounts that can carry an opening balance, and what is posted for each so far (debit minus credit). */
export async function openingState(client: Pick<typeof db, "account" | "journalLine"> = db) {
  const [accounts, sums] = await Promise.all([
    client.account.findMany({ orderBy: { code: "asc" } }),
    client.journalLine.groupBy({ by: ["accountId"], where: { journalEntry: { reference: OPENING_REFERENCE } }, _sum: { debit: true, credit: true } }),
  ]);
  const posted = new Map(sums.map((s) => [s.accountId, Math.round(((s._sum.debit ?? 0) - (s._sum.credit ?? 0)) * 100) / 100]));
  const kinds: readonly string[] = OPENING_TYPES;
  // An account that is switched off, or of another kind, still shows while it holds an opening balance.
  const listed = accounts.filter((a) => (kinds.includes(a.type) && a.active) || (posted.get(a.id) ?? 0) !== 0);
  return { accounts, listed, posted };
}

export type AddedAccount = { error: string; field?: string } | { added: string };

/** One more account for the list, without leaving it. The number is given when none is typed. */
export async function addOpeningAccount(formData: FormData): Promise<AddedAccount> {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) return DENIED;

  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const type = String(formData.get("type") ?? "");
  const typedCode = String(formData.get("code") ?? "").trim();
  if (name.length < 2) return { error: "Write the account's name.", field: "name" };
  if (!(OPENING_TYPES as readonly string[]).includes(type)) return { error: "Choose what kind of account it is.", field: "type" };
  if (typedCode && !/^[A-Za-z0-9.-]{1,20}$/.test(typedCode)) return { error: "A number can have letters, digits, dots and dashes, up to 20.", field: "code" };

  const existing = await db.account.findMany({ select: { code: true, name: true } });
  if (existing.some((a) => a.name.toLowerCase() === name.toLowerCase())) return { error: `There is an account called ${name} already. Look for it in the list below.`, field: "name" };
  if (typedCode && existing.some((a) => a.code === typedCode)) return { error: `Number ${typedCode} is taken. Leave the box empty and the system gives the next free one.`, field: "code" };
  const code = typedCode || nextAccountCode(type as OpeningType, existing.map((a) => a.code));
  if (!code) return { error: "There is no free number left for this kind. Type one yourself.", field: "code" };

  try {
    await db.account.create({ data: { code, name, type: type as OpeningType, isSystem: false, businessId: await requireCurrentBusinessId() } });
  } catch {
    return { error: "That number was taken a moment ago. Try again.", field: "code" };
  }
  await logActivity(session, { action: "Added an account", entityType: "Account", entityLabel: `${code} ${name}`, summary: `Added the account ${code} ${name}` });
  revalidatePath(HERE);
  revalidatePath("/accounting/chart-of-accounts");
  return { added: `${code} ${name}` };
}

/**
 * Saves the whole list. Posts one balanced journal entry holding only what
 * differs from the opening balances posted so far, so it can be saved as often
 * as the accountant needs and nothing already posted is touched.
 */
export async function saveOpeningBalances(formData: FormData): Promise<FieldFormResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) return DENIED;

  const day = String(formData.get("date") ?? "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00:00`) : null;
  if (!date || Number.isNaN(date.getTime())) return { error: "Choose the day these balances are from.", field: "date" };
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) return { error: "That day hasn't come yet. Choose the day the books start.", field: "date" };

  const businessId = await requireCurrentBusinessId();
  let saved: { entryNumber: string; lines: number; total: number } | null;
  try {
    saved = await db.$transaction(async (tx) => {
      // One save at a time per business, or two quick taps would post the same change twice.
      await tx.$queryRaw`SELECT "id" FROM "Business" WHERE "id" = ${businessId} FOR UPDATE`;
      const { listed, posted } = await openingState(tx);
      const typed = new Map<string, TypedRow>(listed.map((a) => [a.id, { debit: String(formData.get(`d:${a.id}`) ?? ""), credit: String(formData.get(`c:${a.id}`) ?? "") }]));
      const plan = planOpening(listed, posted, typed, String(formData.get("balancing") ?? ""));
      if ("error" in plan) throw new Problem(plan.error, plan.field);
      if (plan.lines.length === 0) return null;
      const entry = await postJournalEntry(session, { date, description: posted.size > 0 ? "Opening balances: change" : "Opening balances", reference: OPENING_REFERENCE, lines: plan.lines }, tx);
      return { entryNumber: entry.entryNumber, lines: plan.lines.length, total: plan.lines.reduce((s, l) => s + l.debit, 0) };
    });
  } catch (err) {
    if (err instanceof Problem) return { error: err.message, field: err.field };
    // A closed period and the like: the ledger says why in plain words.
    if (err instanceof Error && /closed accounting period/.test(err.message)) return { error: err.message, field: "date" };
    throw err;
  }
  if (!saved) return { error: "Nothing has changed since these balances were last saved." };

  await logActivity(session, {
    action: "Saved opening balances",
    entityType: "JournalEntry",
    entityLabel: saved.entryNumber,
    summary: `Saved opening balances: ${saved.lines} accounts, ${formatMoney(saved.total, session.currency)} (${saved.entryNumber})`,
  });
  for (const path of [HERE, "/accounting/setup", "/accounting/trial-balance", "/accounting/balance-sheet", "/accounting/general-ledger", "/accounting/journal-entries"]) revalidatePath(path);
  return { go: `${HERE}?saved=${saved.entryNumber}` };
}

class Problem extends Error {
  constructor(message: string, readonly field?: string) {
    super(message);
  }
}
