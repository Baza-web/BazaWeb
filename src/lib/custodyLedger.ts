import "server-only";
import type { TxClient } from "./db";
import type { SessionPayload } from "./auth";
import { getAccountIdByCode, postJournalEntry } from "./ledger";
import { requireCurrentBusinessId } from "./tenantContext";
import { round2 } from "./utils";

/**
 * Auto-postings for stone custody, in the same style as the sale / expense
 * postings in ledger.ts: built on postJournalEntry (balanced to the cent,
 * period lock respected — a locked period throws and the caller's whole
 * transaction rolls back), always inside the caller's transaction.
 *
 * Accounts used (all in DEFAULT_ACCOUNTS): 1000 Cash, 1200 Inventory,
 * 2000 Accounts Payable.
 */

type FeeContext = {
  jobNumber: string;
  sku: string;
  partyName: string;
  amount: number;
  date: Date;
  branchId: string;
};

/**
 * Money leaving the till outside an Expense row. The management statements
 * read cash from LedgerEntry (see accounting/statements), so a cash payment
 * that is NOT a period expense is logged there directly — the same row a
 * purchase-order payment produces, minus the Expense record, because an
 * Expense without a purchase order would be counted as operating expense and
 * the fee would then hit profit twice (once now, again as cost of sale).
 */
async function logCashOut(tx: TxClient, ctx: FeeContext, description: string) {
  await tx.ledgerEntry.create({
    data: {
      businessId: await requireCurrentBusinessId(),
      branchId: ctx.branchId,
      type: "EXPENSE",
      amount: round2(ctx.amount),
      description,
      date: ctx.date,
    },
  });
}

/**
 * A cutter's fee is part of what the stone cost: Dr Inventory (asset).
 * Paid on the spot → Cr Cash. Not paid yet → Cr Accounts Payable, cleared
 * later by postRecutFeePayment. Returns the journal entry id.
 */
export async function postRecutFee(session: SessionPayload, ctx: FeeContext & { paid: boolean }, tx: TxClient): Promise<string> {
  const amount = round2(ctx.amount);
  const [inventoryId, creditId] = await Promise.all([
    getAccountIdByCode("1200", tx),
    getAccountIdByCode(ctx.paid ? "1000" : "2000", tx),
  ]);
  const description = `Recutting fee ${ctx.jobNumber} — ${ctx.sku} (${ctx.partyName})${ctx.paid ? "" : " — unpaid"}`;
  const entry = await postJournalEntry(
    session,
    {
      date: ctx.date,
      description,
      reference: ctx.jobNumber,
      branchId: ctx.branchId,
      lines: [
        { accountId: inventoryId, debit: amount, credit: 0 },
        { accountId: creditId, debit: 0, credit: amount },
      ],
    },
    tx,
  );
  if (ctx.paid) await logCashOut(tx, ctx, `${ctx.jobNumber}: recutting fee paid to ${ctx.partyName}`);
  return entry.id;
}

/** Settles a fee that was booked unpaid: Dr Accounts Payable, Cr Cash. Returns the journal entry id. */
export async function postRecutFeePayment(session: SessionPayload, ctx: FeeContext, tx: TxClient): Promise<string> {
  const amount = round2(ctx.amount);
  const [payableId, cashId] = await Promise.all([getAccountIdByCode("2000", tx), getAccountIdByCode("1000", tx)]);
  const entry = await postJournalEntry(
    session,
    {
      date: ctx.date,
      description: `Recutting fee paid ${ctx.jobNumber} — ${ctx.sku} (${ctx.partyName})`,
      reference: ctx.jobNumber,
      branchId: ctx.branchId,
      lines: [
        { accountId: payableId, debit: amount, credit: 0 },
        { accountId: cashId, debit: 0, credit: amount },
      ],
    },
    tx,
  );
  await logCashOut(tx, ctx, `${ctx.jobNumber}: recutting fee paid to ${ctx.partyName}`);
  return entry.id;
}

/**
 * Pays a supplier for a stone we sold while holding it on consignment. The
 * sale already booked the agreed price as owed (Cr Accounts Payable, see
 * postSaleJournalEntry), so paying is: Dr Accounts Payable, Cr Cash.
 */
export async function postConsignmentSupplierPayment(
  session: SessionPayload,
  ctx: { sku: string; supplierName: string; amount: number; date: Date; branchId: string },
  tx: TxClient,
): Promise<string> {
  const amount = round2(ctx.amount);
  const [payableId, cashId] = await Promise.all([getAccountIdByCode("2000", tx), getAccountIdByCode("1000", tx)]);
  const description = `Consignment settled — ${ctx.sku} paid to ${ctx.supplierName}`;
  const entry = await postJournalEntry(
    session,
    {
      date: ctx.date,
      description,
      reference: ctx.sku,
      branchId: ctx.branchId,
      lines: [
        { accountId: payableId, debit: amount, credit: 0 },
        { accountId: cashId, debit: 0, credit: amount },
      ],
    },
    tx,
  );
  await logCashOut(tx, { jobNumber: ctx.sku, sku: ctx.sku, partyName: ctx.supplierName, amount, date: ctx.date, branchId: ctx.branchId }, description);
  return entry.id;
}
