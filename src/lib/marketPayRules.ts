import type { MarketOrderStatus } from "@prisma/client";
import { roundMoney, type CurrencyCode } from "./currency";
import { isHeld } from "./marketOrderRules";

/**
 * Money that goes through the marketplace's own checkout: who gets what, and
 * when a shop is paid and to where. Plain rules without a database, used by the
 * pages and again by src/lib/marketCheckout.ts before anything is saved.
 */
export type PayTerms = { commission: number; cardRate: number };

/** The terms for free shops, and how soon shops are paid: what the public pages and the support assistant say. */
export type PublicTerms = PayTerms & { payDays: number; newShopSales: number };

/** A new shop whose buyer never said that it arrived. */
export const DAYS_AFTER_SENDING = 30;
export const MOST_PERCENT = 30;

export const percent = (n: number) => `${Number(n.toFixed(2))}%`;

/** "3", "5.5" or "5,5" as people type it. Null when it isn't a percentage we would ever take. */
export function typedPercent(typed: string): number | null {
  const plain = typed.trim().replace(/\s*%$/, "").replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(plain)) return null;
  const n = Number(plain);
  return n <= MOST_PERCENT ? n : null;
}

/** Our part is taken from the price only; the card costs its part of everything that was paid, delivery too. The shop gets the rest, to the cent. */
export function shares(paid: number, order: { amount: number; deliveryCost: number | null }, terms: PayTerms, currency: CurrencyCode) {
  const all = order.amount + (order.deliveryCost ?? 0);
  const price = all > 0 ? (paid * order.amount) / all : 0;
  const commission = roundMoney((price * terms.commission) / 100, currency);
  const cardCost = roundMoney((paid * terms.cardRate) / 100, currency);
  return { commission, cardCost, shopShare: roundMoney(paid - commission - cardCost, currency) };
}

type Paid = {
  status: MarketOrderStatus;
  paidAt: Date | null;
  refundedAt: Date | null;
  shopPaidAt: Date | null;
  sentAt: Date | null;
  receivedAt: Date | null;
  returnDays: number | null;
  problemAt?: Date | null;
  problemClosedAt?: Date | null;
  bankAskedAt?: Date | null;
};

const DAY = 24 * 60 * 60 * 1000;
const plusDays = (from: Date, days: number) => new Date(from.getTime() + days * DAY);

// The bank is in Sri Lanka: no summer time there.
const BANK_CLOCK = 5.5 * 60 * 60 * 1000;
const isWorkday = (local: Date) => local.getUTCDay() !== 0 && local.getUTCDay() !== 6;
/** Eight in the morning, bank time, this many Mondays to Fridays later. Bank holidays aren't known here. */
export function plusWorkingDays(from: Date, days: number): Date {
  const local = new Date(from.getTime() + BANK_CLOCK);
  let day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  for (let left = days; left > 0; ) {
    day += DAY;
    if (isWorkday(new Date(day))) left--;
  }
  return new Date(day + 8 * 60 * 60 * 1000 - BANK_CLOCK);
}
/** Monday to Friday between eight and four, when somebody at the bank reads it. */
export function bankIsOpen(now: Date): boolean {
  const local = new Date(now.getTime() + BANK_CLOCK);
  return isWorkday(local) && local.getUTCHours() >= 8 && local.getUTCHours() < 16;
}

/** `trusted`: its owner is checked, it has finished a few sales, and no buyer has an open complaint. `days`: working days. */
export type PayPlan = { trusted: boolean; days: number };

/**
 * From when the shop can have its share. A shop we know is paid a few working
 * days after it has sent the piece. A new one waits until the buyer has it,
 * and until the days for sending it back are over. Null while nothing is sent.
 */
export function payoutFrom(o: Paid, plan: PayPlan): Date | null {
  if (!o.sentAt) return null;
  if (plan.trusted) return plusWorkingDays(o.sentAt, plan.days);
  if (!o.receivedAt) return plusDays(o.sentAt, DAYS_AFTER_SENDING);
  const back = plusDays(o.receivedAt, o.returnDays ?? 0);
  const days = plusWorkingDays(o.receivedAt, plan.days);
  return back > days ? back : days;
}

export type PayStage = "unpaid" | "held" | "refund" | "refunded" | "done" | "asked" | "due" | "waiting";

/** What the marketplace still has to do with the money of one order. */
export function payStage(o: Paid, plan: PayPlan, now = new Date()): PayStage {
  if (o.refundedAt) return "refunded";
  if (!o.paidAt) return "unpaid";
  if (isHeld(o)) return "held";
  if (o.shopPaidAt) return "done";
  if (o.status === "CANCELLED") return "refund";
  if (o.bankAskedAt) return "asked";
  const from = payoutFrom(o, plan);
  return from && from <= now ? "due" : "waiting";
}

/** How it is said to the shop and to the buyer. */
export const paidWhen = (plan: PayPlan, returnDays: number | null, of: "you" | "the shop") =>
  plan.trusted
    ? `${plan.days} to ${plan.days + 2} working days after ${of === "you" ? "you have" : "it has"} sent the piece with a tracking number`
    : `${plan.days} to ${plan.days + 2} working days after the buyer says the piece has arrived${returnDays ? `, and not before the ${returnDays} days for sending it back are over` : ""}. If the buyer says nothing, ${DAYS_AFTER_SENDING} days after it was sent`;

// --- The shop's bank account ---------------------------------------------------

export type PayAccount = { holder: string; bank: string; branch: string; number: string; abroad: boolean; swift: string };

/** One line, no signs that could change what the bank reads in the e-mail. */
const line = (v: unknown, most = 100) => String(v ?? "").replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, most);

/** What was typed, or which box is wrong. */
export function typedAccount(get: (name: string) => unknown): PayAccount | { error: string; field: string } {
  const account = { holder: line(get("holder")), bank: line(get("bank")), branch: line(get("branch")), number: line(get("number"), 40).replace(/[\s-]/g, "").toUpperCase(), abroad: get("abroad") === "yes", swift: line(get("swift"), 20).replace(/\s/g, "").toUpperCase() };
  if (account.holder.length < 3) return { error: "Write the name on the bank account.", field: "holder" };
  if (account.bank.length < 2) return { error: "Write the name of the bank.", field: "bank" };
  if (account.branch.length < 2) return { error: "Write the branch.", field: "branch" };
  if (!/^[A-Z0-9]{5,34}$/.test(account.number) || !/\d{4}/.test(account.number)) return { error: "That isn't a complete account number. Look at it again.", field: "number" };
  if (account.abroad && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(account.swift)) return { error: "A bank outside Sri Lanka needs its SWIFT code: 8 or 11 letters and numbers.", field: "swift" };
  return account;
}

export const accountEnd = (a: PayAccount) => `${a.bank}, account ending ${a.number.slice(-4)}`;
/** The same for one order for ever: the bank pays each only once. */
export const payReference = (o: { number: number }) => `GEMLOG-${o.number}`;

/** The same for somebody who has no shop yet. */
export const paidWhenPublic = (t: PublicTerms) =>
  `${t.payDays} to ${t.payDays + 2} working days after you send the piece with a tracking number. While your shop is new, that is until we have checked who you are${t.newShopSales > 0 ? ` and you have finished ${t.newShopSales} sales` : ""}, the days count from when the buyer has the piece, and not before the days for sending it back are over`;

/** The two percentages as sellers read them on the public pages. */
export const sellerCost = (t: PayTerms) => `${percent(t.commission)} of the price to us, and ${percent(t.cardRate)} for the card payment`;
