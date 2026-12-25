import type { MarketOrderStatus } from "@prisma/client";
import { roundMoney, type CurrencyCode } from "./currency";
import { isHeld } from "./marketOrderRules";

/**
 * Money that goes through the marketplace's own checkout: who gets what, and
 * when a shop is paid. Plain rules without a database, used by the pages and
 * again by src/lib/marketCheckout.ts before anything is saved.
 */
export type PayTerms = { commission: number; cardRate: number };

/** The buyer has a few days to open the parcel, or as long as the shop itself promises to take the piece back. */
export const DAYS_AFTER_ARRIVAL = 3;
/** The buyer never said that it arrived. */
export const DAYS_AFTER_SENDING = 30;
export const MOST_PERCENT = 30;
export const PAYOUT_LENGTH = 1000;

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
};

const plusDays = (from: Date, days: number) => new Date(from.getTime() + days * 24 * 60 * 60 * 1000);

/** From when the shop can have its share. Null while the piece hasn't been sent. */
export function payoutFrom(o: Paid): Date | null {
  if (o.receivedAt) return plusDays(o.receivedAt, Math.max(DAYS_AFTER_ARRIVAL, o.returnDays ?? 0));
  return o.sentAt ? plusDays(o.sentAt, DAYS_AFTER_SENDING) : null;
}

export type PayStage = "unpaid" | "held" | "refund" | "refunded" | "done" | "due" | "waiting";

/** What the marketplace still has to do with the money of one order. */
export function payStage(o: Paid, now = new Date()): PayStage {
  if (o.refundedAt) return "refunded";
  if (!o.paidAt) return "unpaid";
  if (o.shopPaidAt) return "done";
  if (o.status === "CANCELLED") return "refund";
  if (isHeld(o)) return "held";
  const from = payoutFrom(o);
  return from && from <= now ? "due" : "waiting";
}

/** The two percentages as sellers read them on the public pages. */
export const sellerCost = (t: PayTerms) => `${percent(t.commission)} of the price to us, and ${percent(t.cardRate)} for the card payment`;
