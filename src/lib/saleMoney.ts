import { round2 } from "./utils";
import { fromBook, isUsableRate, roundMoney, toBook, type CurrencyCode, type Price } from "./currency";

/**
 * What a sale is worth, in the currency the customer is charged in and in the
 * business's own books. Pure arithmetic, shared by the server action that
 * records the sale and by the form that previews it.
 */
export type SaleInput = {
  /** Prices, discount, tax and payment are all in `currency`. */
  lines: { quantity: number; priceEach: number }[];
  discount: number;
  /** A percentage when a tax rate is picked; else `tax` is the typed amount. */
  taxPercent: number | null;
  tax: number;
  paid: number;
  currency: CurrencyCode;
  book: CurrencyCode;
  /** Books per one unit of `currency`; 1 when they are the same. */
  rate: number;
};

type Amounts = { subtotal: number; discount: number; tax: number; total: number; paid: number };
export type SaleMoney = {
  charged: Amounts;
  /** Always adds up: subtotal − discount + tax = total. */
  books: Amounts;
  linePricesInBooks: number[];
  status: "PAID" | "PARTIAL" | "UNPAID";
};

export function saleMoney(input: SaleInput): SaleMoney {
  const { currency, book, rate } = input;
  const round = (n: number) => roundMoney(n, currency);
  const subtotal = round(input.lines.reduce((sum, l) => sum + round(l.priceEach * l.quantity), 0));
  const discount = round(input.discount);
  const tax = round(input.taxPercent === null ? input.tax : Math.max(subtotal - discount, 0) * (input.taxPercent / 100));
  const total = round(Math.max(subtotal - discount + tax, 0));
  const paid = round(input.paid);
  const charged = { subtotal, discount, tax, total, paid };
  const status = paid >= total ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";
  if (currency === book) {
    return { charged, books: charged, linePricesInBooks: input.lines.map((l) => l.priceEach), status };
  }
  // The total is converted once and the subtotal follows from it, so the
  // books add up to the cent instead of every line rounding its own way.
  const bookTotal = toBook(total, rate, book);
  const bookDiscount = toBook(discount, rate, book);
  const bookTax = toBook(tax, rate, book);
  return {
    charged,
    books: {
      subtotal: round2(Math.max(bookTotal + bookDiscount - bookTax, 0)),
      discount: bookDiscount,
      tax: bookTax,
      total: bookTotal,
      paid: paid >= total ? bookTotal : toBook(paid, rate, book),
    },
    linePricesInBooks: input.lines.map((l) => toBook(l.priceEach, rate, book)),
    status,
  };
}

/**
 * What one line really brought in, in the books: its price less its share of the discount given on the whole sale.
 * The lines of a sale add up to its subtotal − discount, so a report by item agrees with the sales themselves.
 */
export function lineRevenue(line: { priceEach: number; quantity: number }, sale: { subtotal: number; discount: number }): number {
  const full = line.priceEach * line.quantity;
  return sale.subtotal > 0 ? full * Math.max(1 - sale.discount / sale.subtotal, 0) : full;
}

/** A stone's own price in the currency of a sale: exact when it was priced in that currency, converted otherwise. */
export function ownPriceIn(item: { price: Price; sellingPrice: number }, currency: CurrencyCode, rate: number, book: CurrencyCode): number {
  if (item.price.currency === currency) return item.price.amount;
  if (currency === book) return item.sellingPrice;
  return isUsableRate(rate) ? fromBook(item.sellingPrice, rate, currency) : 0;
}

/** The parts of a stored sale a later payment needs. */
export type OpenSale = {
  total: number;
  amountPaid: number;
  currency: CurrencyCode | null;
  exchangeRate: number | null;
  totalInCurrency: number | null;
  paidInCurrency: number | null;
};

/** What the customer still owes, in the currency on their invoice. */
export function outstandingOf(sale: OpenSale, book: CurrencyCode): { amount: number; currency: CurrencyCode } {
  if (sale.currency && sale.totalInCurrency !== null) {
    return { amount: roundMoney(Math.max(sale.totalInCurrency - (sale.paidInCurrency ?? 0), 0), sale.currency), currency: sale.currency };
  }
  return { amount: roundMoney(Math.max(sale.total - sale.amountPaid, 0), book), currency: book };
}

export type PaymentEffect = {
  /** Settled, in the books' currency at the sale's own rate. */
  settledInBooks: number;
  /** Settled, in the invoice's currency; null for a sale in the books' currency. */
  settledInCurrency: number | null;
  /** Money received in the books' currency minus what it settled. */
  exchangeDifference: number;
  /** For the payment row, when the money came in another currency than the books. */
  received: { currency: CurrencyCode; amount: number; rate: number } | null;
  clears: boolean;
};

/**
 * One later payment. `rate` is always the day's value of the foreign currency
 * involved in the books' currency (1 when none is):
 *  - sale in the books' currency, paid in another: worth amount × rate;
 *  - sale in USD, paid in USD: settles that many dollars. The dollars are
 *    worth amount × today's rate, but were booked at the sale's rate — the
 *    gap is an exchange gain or loss;
 *  - sale in USD, paid in the books' currency: settles amount ÷ rate dollars.
 * Any third currency has no single answer and is refused (null).
 */
export function paymentEffect(sale: OpenSale, book: CurrencyCode, payment: { currency: CurrencyCode; amount: number; rate: number }): PaymentEffect | null {
  const owed = outstandingOf(sale, book);
  if (!sale.currency || sale.exchangeRate === null) {
    const worth = payment.currency === book ? roundMoney(payment.amount, book) : toBook(payment.amount, payment.rate, book);
    return {
      settledInBooks: worth,
      settledInCurrency: null,
      exchangeDifference: 0,
      received: payment.currency === book ? null : { ...payment },
      clears: worth >= owed.amount,
    };
  }
  if (payment.currency !== sale.currency && payment.currency !== book) return null;
  const inSale = payment.currency === sale.currency ? roundMoney(payment.amount, sale.currency) : roundMoney(payment.amount / payment.rate, sale.currency);
  const worth = payment.currency === sale.currency ? toBook(payment.amount, payment.rate, book) : roundMoney(payment.amount, book);
  const clears = inSale >= owed.amount;
  // The last payment settles exactly what the books still show, so no stray cent is left owing.
  const settledInBooks = clears ? round2(sale.total - sale.amountPaid) : toBook(inSale, sale.exchangeRate, book);
  return {
    settledInBooks,
    settledInCurrency: inSale,
    exchangeDifference: round2(worth - settledInBooks),
    received: payment.currency === book ? null : { ...payment },
    clears,
  };
}

/** A typed rate this far from the known one is more likely a slipped decimal than a good deal. */
export const RATE_CHECK = 0.1;
export function rateLooksWrong(typed: number, known: number | undefined): boolean {
  return known !== undefined && Math.abs(typed / known - 1) > RATE_CHECK;
}
