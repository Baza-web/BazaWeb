import "server-only";
import { normaliseSaleCost, totalCost, type SaleCost } from "./saleCost";
import { db, type DbClient } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";
import type { SessionPayload } from "./auth";
import { round2 } from "./utils";
import type { AccountType } from "@prisma/client";

/**
 * Chart of Accounts defaults, per the business's requested account
 * structure. Seeded once (see seedDefaultAccounts) — idempotent, never
 * overwrites or duplicates an account that already exists by code.
 */
export const DEFAULT_ACCOUNTS: { code: string; name: string; type: AccountType }[] = [
  // Assets
  { code: "1000", name: "Cash", type: "ASSET" },
  { code: "1010", name: "Bank", type: "ASSET" },
  { code: "1020", name: "Petty Cash", type: "ASSET" },
  { code: "1100", name: "Accounts Receivable", type: "ASSET" },
  { code: "1200", name: "Inventory", type: "ASSET" },
  { code: "1500", name: "Fixed Assets", type: "ASSET" },
  // Contra-asset: a credit balance that nets against Fixed Assets' debit
  // balance to give real net book value — see src/lib/assets.ts.
  { code: "1510", name: "Accumulated Depreciation", type: "ASSET" },
  { code: "1900", name: "Other Assets", type: "ASSET" },
  // Liabilities
  { code: "2000", name: "Accounts Payable", type: "LIABILITY" },
  { code: "2100", name: "Customer Advances", type: "LIABILITY" },
  { code: "2200", name: "Outstanding Salaries", type: "LIABILITY" },
  { code: "2900", name: "Other Liabilities", type: "LIABILITY" },
  // Equity
  { code: "3000", name: "Owner's Capital", type: "EQUITY" },
  { code: "3100", name: "Retained Earnings", type: "EQUITY" },
  { code: "3200", name: "Current Year Earnings", type: "EQUITY" },
  { code: "3300", name: "Historical Data Suspense", type: "EQUITY" },
  // Income
  { code: "4000", name: "Jewelry Sales", type: "INCOME" },
  { code: "4010", name: "Gemstone Sales", type: "INCOME" },
  { code: "4020", name: "Custom Orders", type: "INCOME" },
  { code: "4030", name: "Workshop Income", type: "INCOME" },
  { code: "4900", name: "Other Income", type: "INCOME" },
  // Net: a gain is a credit, a loss a debit. See Sale.exchangeDifference.
  { code: "4910", name: "Currency Exchange Gains and Losses", type: "INCOME" },
  // Expenses
  { code: "5000", name: "Salaries", type: "EXPENSE" },
  { code: "5005", name: "Cost of Goods Sold", type: "EXPENSE" },
  { code: "5010", name: "Rent", type: "EXPENSE" },
  { code: "5020", name: "Marketing", type: "EXPENSE" },
  { code: "5030", name: "Transportation", type: "EXPENSE" },
  { code: "5040", name: "Utilities", type: "EXPENSE" },
  { code: "5050", name: "Packaging", type: "EXPENSE" },
  { code: "5060", name: "Administration", type: "EXPENSE" },
  { code: "5070", name: "Workshop Expenses", type: "EXPENSE" },
  { code: "5080", name: "Bank Charges", type: "EXPENSE" },
  { code: "5110", name: "Depreciation Expense", type: "EXPENSE" },
  { code: "5900", name: "Other Expenses", type: "EXPENSE" },
];

/** Idempotent — only inserts accounts whose code doesn't already exist. Safe to call repeatedly; never overwrites or duplicates. */
export async function seedDefaultAccounts(client: DbClient = db) {
  const existing = await client.account.findMany({ select: { code: true } });
  const existingCodes = new Set(existing.map((a) => a.code));
  const toCreate = DEFAULT_ACCOUNTS.filter((a) => !existingCodes.has(a.code));
  if (toCreate.length === 0) return { created: 0 };
  const businessId = await requireCurrentBusinessId();
  // skipDuplicates matters here, not just belt-and-braces: getAccountIdByCode can call this
  // from two concurrent lookups (see Promise.all in postSaleJournalEntry/assets.ts) that both
  // read "code X is missing" before either has inserted it — without this, the second insert
  // hits a unique constraint violation instead of silently becoming a no-op.
  await client.account.createMany({
    data: toCreate.map((a) => ({ ...a, isSystem: true, businessId })),
    skipDuplicates: true,
  });
  return { created: toCreate.length };
}

/**
 * Based on the highest entryNumber that actually exists, never a row
 * count — a count desyncs the moment any entry is ever deleted (e.g.
 * voiding a sale deletes the Sale row, but its JournalEntry/reversal pair
 * stay forever per this file's own reversal-only policy, so the count
 * only ever drops relative to numbers already issued) and then collides
 * with an existing entryNumber on the very next post.
 */
async function nextEntryNumber(client: DbClient): Promise<string> {
  const last = await client.journalEntry.findFirst({ orderBy: { entryNumber: "desc" }, select: { entryNumber: true } });
  const lastSeq = last ? parseInt(last.entryNumber.replace("JE-", ""), 10) : 0;
  return `JE-${String(lastSeq + 1).padStart(6, "0")}`;
}

/** Looks an account up by its chart-of-accounts code, seeding the defaults once (idempotent) if it isn't there yet — covers an install that predates a newly-added default account code. Throws if the code is genuinely unknown. */
export async function getAccountIdByCode(code: string, client: DbClient): Promise<string> {
  const found = await client.account.findFirst({ where: { code } });
  if (found) return found.id;
  await seedDefaultAccounts(client);
  const retried = await client.account.findFirstOrThrow({ where: { code } });
  return retried.id;
}

/** Expense categories are free text (see the "category" input on the Accounting page). Maps a category to its chart-of-accounts code, with a few known synonyms, falling back to "Other Expenses" rather than failing — auto-posting must never block recording an expense just because its category doesn't match an account name. */
const EXPENSE_NAME_TO_CODE = new Map(
  DEFAULT_ACCOUNTS.filter((a) => a.type === "EXPENSE" && a.code !== "5005").map((a) => [a.name.toLowerCase(), a.code]),
);
const EXPENSE_CATEGORY_OVERRIDES: Record<string, string> = {
  "purchase order": "1200", // buying inventory is an asset purchase, not an expense
  payroll: "5000",
};

async function resolveExpenseDebitAccountId(category: string, client: DbClient): Promise<string> {
  const key = category.trim().toLowerCase();
  const code = EXPENSE_CATEGORY_OVERRIDES[key] ?? EXPENSE_NAME_TO_CODE.get(key) ?? "5900";
  return getAccountIdByCode(code, client);
}

/**
 * Blocks posting a fresh journal entry (Sale, Expense, Payroll, or a manual
 * one) dated on or before the business's locked-through date, if it has
 * one — see Business.accountingLockedThrough, set from Accounting Setup.
 * Deliberately does NOT apply to reverseJournalEntry, which bypasses
 * postJournalEntry entirely: correcting a mistake must always stay
 * possible even inside a closed period, only *new* activity is blocked.
 */
async function assertPeriodNotLocked(businessId: string, date: Date, client: DbClient) {
  const business = await client.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { accountingLockedThrough: true },
  });
  // "Locked through" is a calendar date, not an instant — compare against
  // the END of that day, or anything posted later the same day (almost
  // everything, since a lock is normally set first thing that morning)
  // would wrongly slip through a plain timestamp comparison.
  const lockEnd = business.accountingLockedThrough ? new Date(business.accountingLockedThrough) : null;
  lockEnd?.setHours(23, 59, 59, 999);
  if (lockEnd && date <= lockEnd) {
    const lockedThrough = business.accountingLockedThrough!.toISOString().slice(0, 10);
    throw new Error(
      `This date falls inside a closed accounting period (locked through ${lockedThrough}). Reopen it from Accounting Setup first if this entry is genuinely needed.`,
    );
  }
}

export type JournalLineInput = { accountId: string; debit: number; credit: number };

/**
 * Posts a balanced double-entry journal entry. Rejects anything where
 * total debits don't exactly equal total credits (to the cent), or
 * where a line has both a debit and a credit, or neither. Every line's
 * amount is rounded to 2 decimals first (decimal-safe: compares rounded
 * cents, not raw floats) so near-equal floating point sums can't slip
 * through as "balanced".
 *
 * `client` lets a caller fold this into its own `$transaction` (e.g.
 * posting a sale's revenue entry atomically with the sale row itself).
 * `link` optionally ties the entry to the Sale/Expense it was posted
 * for, so it can be found again later for a reversal or a repost.
 */
export async function postJournalEntry(
  session: SessionPayload,
  input: {
    date: Date;
    description: string;
    reference?: string;
    branchId?: string | null;
    department?: string | null;
    lines: JournalLineInput[];
  },
  client: DbClient = db,
  link?: { saleId?: string; expenseId?: string },
) {
  const lines = input.lines.map((l) => ({
    accountId: l.accountId,
    debit: round2(l.debit || 0),
    credit: round2(l.credit || 0),
  }));

  if (lines.length < 2) throw new Error("A journal entry needs at least two lines.");
  for (const line of lines) {
    if (line.debit > 0 && line.credit > 0) throw new Error("A line can't have both a debit and a credit.");
    if (line.debit === 0 && line.credit === 0) throw new Error("Every line needs either a debit or a credit amount.");
    if (line.debit < 0 || line.credit < 0) throw new Error("Amounts can't be negative.");
  }

  const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (totalDebit !== totalCredit) {
    throw new Error(`Entry is unbalanced: total debits (${totalDebit}) must equal total credits (${totalCredit}).`);
  }
  if (totalDebit === 0) throw new Error("Entry has no amount.");

  const businessId = await requireCurrentBusinessId();
  await assertPeriodNotLocked(businessId, input.date, client);
  const entryNumber = await nextEntryNumber(client);
  return client.journalEntry.create({
    data: {
      entryNumber,
      date: input.date,
      description: input.description,
      reference: input.reference || null,
      branchId: input.branchId || null,
      department: input.department || null,
      createdById: session.staffId,
      saleId: link?.saleId,
      expenseId: link?.expenseId,
      businessId,
      lines: { create: lines.map((l) => ({ ...l, businessId })) },
    },
    include: { lines: { include: { account: true } } },
  });
}

/** Corrections happen via a reversal, never by editing or deleting a posted entry. Creates a new balanced entry with every line's debit/credit flipped. */
export async function reverseJournalEntry(session: SessionPayload, entryId: string, client: DbClient = db) {
  const original = await client.journalEntry.findUniqueOrThrow({ where: { id: entryId }, include: { lines: true } });
  if (original.reversalOfId) throw new Error("A reversal entry can't itself be reversed.");
  const existingReversal = await client.journalEntry.findFirst({ where: { reversalOfId: entryId } });
  if (existingReversal) throw new Error("This entry has already been reversed.");

  const businessId = await requireCurrentBusinessId();
  const entryNumber = await nextEntryNumber(client);
  return client.journalEntry.create({
    data: {
      entryNumber,
      date: new Date(),
      description: `Reversal of ${original.entryNumber}: ${original.description}`,
      reference: original.reference,
      branchId: original.branchId,
      department: original.department,
      createdById: session.staffId,
      reversalOfId: original.id,
      businessId,
      lines: {
        create: original.lines.map((l) => ({ accountId: l.accountId, debit: l.credit, credit: l.debit, businessId })),
      },
    },
    include: { lines: { include: { account: true } } },
  });
}

/**
 * Auto-posts a sale's revenue (and, when it has one, its cost of goods
 * sold) the moment the sale itself is recorded. Debits Cash for what was
 * actually paid and Accounts Receivable for the rest (a sale is never
 * fully "unpaid" in the ledger sense — whatever isn't paid yet is owed),
 * credits Jewelry Sales for the sale total minus tax, and — when the
 * sold items have a cost basis — debits Cost of Goods Sold and credits
 * Inventory for the sum of their cost prices.
 *
 * When the sale has a `taxAccountId` (its TaxRate's linked liability
 * account), the tax portion is split into its own credit line there
 * instead of being lumped into revenue — so Jewelry Sales reflects real
 * revenue and the tax collected on the authorities' behalf shows up as
 * what it actually is: a liability, not income. A sale with no tax (or
 * tax typed before TaxRate existed) behaves exactly as before: the whole
 * total credits revenue.
 *
 * All amounts are in the business's own currency, also for a sale made in
 * another one: later payments at a different rate leave a difference, which
 * goes to its own account so Accounts Receivable still clears exactly.
 */
export async function postSaleJournalEntry(
  session: SessionPayload,
  sale: {
    id: string;
    invoiceNumber: string;
    branchId: string;
    total: number;
    amountPaid: number;
    date?: Date;
    tax?: number;
    taxAccountId?: string | null;
    /** Sale.exchangeDifference: money received above (+) or below (−) what it settled. */
    exchangeDifference?: number;
  },
  costOfGoodsSold: number | SaleCost,
  client: DbClient = db,
) {
  const cost = normaliseSaleCost(costOfGoodsSold);
  const [cashId, arId, revenueId] = await Promise.all([
    getAccountIdByCode("1000", client),
    getAccountIdByCode("1100", client),
    getAccountIdByCode("4000", client),
  ]);

  const amountPaid = round2(Math.min(sale.amountPaid, sale.total));
  const receivable = round2(Math.max(sale.total - amountPaid, 0));
  const tax = round2(sale.tax ?? 0);
  const splitTax = Boolean(sale.taxAccountId) && tax > 0;
  const revenueAmount = round2(sale.total - (splitTax ? tax : 0));

  const difference = round2(sale.exchangeDifference ?? 0);
  const received = round2(amountPaid + difference);

  const lines: JournalLineInput[] = [];
  if (received > 0) lines.push({ accountId: cashId, debit: received, credit: 0 });
  if (difference !== 0) {
    const exchangeId = await getAccountIdByCode("4910", client);
    lines.push({ accountId: exchangeId, debit: Math.max(-difference, 0), credit: Math.max(difference, 0) });
  }
  if (receivable > 0) lines.push({ accountId: arId, debit: receivable, credit: 0 });
  lines.push({ accountId: revenueId, debit: 0, credit: revenueAmount });
  if (splitTax) lines.push({ accountId: sale.taxAccountId!, debit: 0, credit: tax });

  if (totalCost(cost) > 0) {
    const cogsId = await getAccountIdByCode("5005", client);
    lines.push({ accountId: cogsId, debit: totalCost(cost), credit: 0 });
    // Our own stock leaves Inventory…
    if (cost.own > 0) lines.push({ accountId: await getAccountIdByCode("1200", client), debit: 0, credit: cost.own });
    // …a stone held on consignment from a supplier was never in it: its agreed price becomes owed to the supplier.
    if (cost.consigned > 0) lines.push({ accountId: await getAccountIdByCode("2000", client), debit: 0, credit: cost.consigned });
  }

  return postJournalEntry(
    session,
    { date: sale.date ?? new Date(), description: `Sale ${sale.invoiceNumber}`, reference: sale.invoiceNumber, branchId: sale.branchId, lines },
    client,
    { saleId: sale.id },
  );
}

/** Finds the live (unreversed) journal entry for a sale, if any, and reverses it — used when a sale is edited (before posting a fresh entry) or voided. A no-op if the sale was never posted or its entry was already reversed. */
export async function reverseSaleJournalEntry(session: SessionPayload, saleId: string, client: DbClient = db) {
  const entry = await client.journalEntry.findFirst({ where: { saleId } });
  if (!entry) return null;
  const alreadyReversed = await client.journalEntry.findFirst({ where: { reversalOfId: entry.id } });
  if (alreadyReversed) return null;
  return reverseJournalEntry(session, entry.id, client);
}

/** Reverses a sale's current journal entry (if any) and posts a fresh one reflecting its new discount/amountPaid — the only way a posted entry's numbers ever change, since posted entries themselves are never edited. */
export async function repostSaleJournalEntry(
  session: SessionPayload,
  sale: {
    id: string;
    invoiceNumber: string;
    branchId: string;
    total: number;
    amountPaid: number;
    tax?: number;
    taxAccountId?: string | null;
    /** Sale.exchangeDifference: money received above (+) or below (−) what it settled. */
    exchangeDifference?: number;
  },
  costOfGoodsSold: number | SaleCost,
  client: DbClient = db,
) {
  const existing = await client.journalEntry.findFirst({ where: { saleId: sale.id } });
  if (existing) {
    const alreadyReversed = await client.journalEntry.findFirst({ where: { reversalOfId: existing.id } });
    if (!alreadyReversed) await reverseJournalEntry(session, existing.id, client);
    // Free the unique saleId slot so the fresh entry below can claim it; the superseded
    // entry (and its reversal) stay forever, identifiable by entryNumber/reference.
    await client.journalEntry.update({ where: { id: existing.id }, data: { saleId: null } });
  }
  return postSaleJournalEntry(session, sale, costOfGoodsSold, client);
}

/**
 * Auto-posts an expense the moment it's recorded: debits the account its
 * category maps to (falling back to "Other Expenses"; "Purchase order"
 * debits Inventory instead, since that's buying stock, not spending; and
 * "Payroll" debits Salaries), credits Cash for the full amount — expenses
 * in this system are recorded as already paid, with no separate AP step.
 */
export async function postExpenseJournalEntry(
  session: SessionPayload,
  expense: { id: string; category: string; description: string; amount: number; branchId: string; date: Date },
  client: DbClient = db,
) {
  const [debitAccountId, cashId] = await Promise.all([
    resolveExpenseDebitAccountId(expense.category, client),
    getAccountIdByCode("1000", client),
  ]);

  return postJournalEntry(
    session,
    {
      date: expense.date,
      description: expense.description,
      branchId: expense.branchId,
      lines: [
        { accountId: debitAccountId, debit: expense.amount, credit: 0 },
        { accountId: cashId, debit: 0, credit: expense.amount },
      ],
    },
    client,
    { expenseId: expense.id },
  );
}

/** Finds the live (unreversed) journal entry for an expense, if any, and reverses it. A no-op if the expense was never posted or its entry was already reversed. */
export async function reverseExpenseJournalEntry(session: SessionPayload, expenseId: string, client: DbClient = db) {
  const entry = await client.journalEntry.findFirst({ where: { expenseId } });
  if (!entry) return null;
  const alreadyReversed = await client.journalEntry.findFirst({ where: { reversalOfId: entry.id } });
  if (alreadyReversed) return null;
  return reverseJournalEntry(session, entry.id, client);
}

/** Reverses an expense's current journal entry (if any) and posts a fresh one reflecting its new category/amount. */
export async function repostExpenseJournalEntry(
  session: SessionPayload,
  expense: { id: string; category: string; description: string; amount: number; branchId: string; date: Date },
  client: DbClient = db,
) {
  const existing = await client.journalEntry.findFirst({ where: { expenseId: expense.id } });
  if (existing) {
    const alreadyReversed = await client.journalEntry.findFirst({ where: { reversalOfId: existing.id } });
    if (!alreadyReversed) await reverseJournalEntry(session, existing.id, client);
    await client.journalEntry.update({ where: { id: existing.id }, data: { expenseId: null } });
  }
  return postExpenseJournalEntry(session, expense, client);
}
