import "server-only";
import { Prisma } from "@prisma/client";
import { unscopedDb } from "./db";
import { asCurrency, CURRENCY_CODES, roundMoney, type CurrencyCode } from "./currency";
import { clientName } from "./clientAccess";
import { covers, moneyState, perMonth, today, type Every, type MoneyState } from "./clientMoneyMath";

/**
 * What clients of the group's systems pay the platform owner, and what has
 * arrived. The owner's own record, not a tenant's, so it uses unscopedDb: every
 * caller must have passed requirePlatformSuperadmin() or isPlatformSuperadmin().
 * It charges nobody and switches nobody off.
 */
const withPayments = {
  client: { include: { business: { select: { name: true, active: true } } } },
  payments: { orderBy: { number: "asc" } },
} satisfies Prisma.ClientFeeInclude;
type Row = Prisma.ClientFeeGetPayload<{ include: typeof withPayments }>;

function read(fee: Row) {
  const every = fee.every as Every;
  const currency = asCurrency(fee.currency);
  const terms = { every, firstDueOn: fee.firstDueOn, endedOn: fee.endedOn };
  let paid = 0;
  const payments = fee.payments.map((p) => {
    const covered = p.cancelledAt ? null : covers(terms, paid, p.periods);
    if (!p.cancelledAt) paid += p.periods;
    return { ...p, covered };
  });
  const { state, nextDue, behind } = moneyState(terms, paid);
  return { ...fee, every, currency, clientLabel: clientName(fee.client), payments, paid, state, nextDue, behind, owed: roundMoney(behind * fee.amount, currency) };
}
export type Fee = ReturnType<typeof read>;

const ORDER: MoneyState[] = ["late", "soon", "ok", "paid", "ended"];

export async function listFees(clientId?: string): Promise<Fee[]> {
  const rows = await unscopedDb.clientFee.findMany({ where: clientId ? { clientId } : {}, include: withPayments, orderBy: { createdAt: "asc" } });
  return rows.map(read).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.nextDue?.getTime() ?? 0) - (b.nextDue?.getTime() ?? 0));
}

/** For the menu: how many clients are late. */
export async function clientsLate(): Promise<number> {
  return new Set((await listFees()).filter((f) => f.state === "late").map((f) => f.clientId)).size;
}

export async function getReceipt(paymentId: string) {
  const found = await unscopedDb.clientFeePayment.findUnique({ where: { id: paymentId }, select: { feeId: true } });
  if (!found) return null;
  const fee = read(await unscopedDb.clientFee.findUniqueOrThrow({ where: { id: found.feeId }, include: withPayments }));
  return { fee, payment: fee.payments.find((p) => p.id === paymentId)! };
}

/** One total per currency, never added together: "USD 40.00" and "LKR 12,000.00" stay two amounts. */
export type Totals = { currency: CurrencyCode; amount: number }[];
function totals(parts: { currency: CurrencyCode; amount: number }[]): Totals {
  return CURRENCY_CODES.map((currency) => ({ currency, amount: roundMoney(parts.reduce((sum, p) => sum + (p.currency === currency ? p.amount : 0), 0), currency) })).filter((t) => t.amount > 0);
}

export function summary(fees: Fee[], months = 12) {
  const running = fees.filter((f) => f.state !== "ended" && f.every !== "ONCE");
  const arrived = fees.flatMap((f) => f.payments.filter((p) => !p.cancelledAt).map((p) => ({ currency: f.currency, amount: p.amount, month: p.receivedOn.toISOString().slice(0, 7) })));
  const now = today();
  const byMonth = Array.from({ length: months }, (_, i) => {
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = first.toISOString().slice(0, 7);
    return { first, totals: totals(arrived.filter((p) => p.month === key)) };
  });
  const oldest = byMonth.findLastIndex((m) => m.totals.length > 0);
  return {
    // Someone who has really paid and still goes on. A promise isn't a paying client.
    payingClients: new Set(running.filter((f) => f.paid > 0).map((f) => f.clientId)).size,
    agreedPerMonth: totals(running.map((f) => ({ currency: f.currency, amount: perMonth(f.amount, f.every) }))),
    late: totals(fees.map((f) => ({ currency: f.currency, amount: f.owed }))),
    thisMonth: byMonth[0].totals,
    byMonth: byMonth.slice(0, oldest + 1), // nothing before the first money
    ever: totals(arrived),
  };
}

export type FeeTerms = { what: string; amount: number; currency: CurrencyCode; every: Every; firstDueOn: Date };
type Result = { error?: string };
class Refused extends Error {}

/** One change to a fee at a time, on its state at that moment: two taps on Save can't record a payment twice. */
async function change(feeId: string, act: (tx: Prisma.TransactionClient, fee: Fee) => Promise<unknown>): Promise<Result> {
  try {
    await unscopedDb.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "ClientFee" WHERE "id" = ${feeId} FOR UPDATE`;
      const row = await tx.clientFee.findUnique({ where: { id: feeId }, include: withPayments });
      if (!row) throw new Refused("This price is no longer on the list. Reload the page.");
      await act(tx, read(row));
    });
    return {};
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
}

export async function addFee(clientId: string, terms: FeeTerms, by: string): Promise<Result> {
  if (!(await unscopedDb.platformClient.findUnique({ where: { id: clientId }, select: { id: true } }))) return { error: "This client is no longer on the list." };
  await unscopedDb.clientFee.create({ data: { clientId, ...terms, createdByEmail: by } });
  return {};
}

const LOCKED = "They have already paid for this, so how often, the first day and the currency can't change. End it and add a new price instead.";

/** `terms` without the last three when the page didn't offer them. */
export const editFee = (feeId: string, terms: Pick<FeeTerms, "what" | "amount"> & Partial<FeeTerms>) =>
  change(feeId, async (tx, fee) => {
    const moved = (terms.currency && terms.currency !== fee.currency) || (terms.every && terms.every !== fee.every) || (terms.firstDueOn && terms.firstDueOn.getTime() !== fee.firstDueOn.getTime());
    if (fee.paid > 0 && moved) throw new Refused(LOCKED);
    await tx.clientFee.update({ where: { id: feeId }, data: terms });
  });

export const setEnded = (feeId: string, ended: boolean) => change(feeId, (tx) => tx.clientFee.update({ where: { id: feeId }, data: { endedOn: ended ? today() : null } }));

/** Only one nothing was ever paid on: written down by mistake. */
export const removeFee = (feeId: string) =>
  change(feeId, async (tx, fee) => {
    if (fee.payments.length > 0) throw new Refused("A payment was written down for this, so it stays. End it instead.");
    await tx.clientFee.delete({ where: { id: feeId } });
  });

export type Payment = { amount: number; periods: number; receivedOn: Date; method: string; note: string | null };

/** `paidBefore`: what the page showed as paid for. If that changed meanwhile, this payment may already be in. */
export const recordPayment = (feeId: string, paidBefore: number, payment: Payment, by: string) =>
  change(feeId, async (tx, fee) => {
    if (fee.state === "ended") throw new Refused("This has ended. Open it again first.");
    if (fee.paid !== paidBefore || fee.state === "paid") throw new Refused("A payment was just written down for this. Reload the page and check before adding another.");
    await tx.clientFeePayment.create({ data: { feeId, ...payment, periods: fee.every === "ONCE" ? 1 : payment.periods, recordedByEmail: by } });
  });

/** Newest first, so the days on the receipts before it stay true. */
export const cancelPayment = (feeId: string, paymentId: string, reason: string, by: string) =>
  change(feeId, async (tx, fee) => {
    const newest = fee.payments.filter((p) => !p.cancelledAt).at(-1);
    if (newest?.id !== paymentId) throw new Refused("Only the newest payment can be cancelled. Cancel the later ones first.");
    await tx.clientFeePayment.update({ where: { id: paymentId }, data: { cancelledAt: new Date(), cancelledByEmail: by, cancelReason: reason } });
  });
