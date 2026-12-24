/**
 * Currencies the platform knows. Client-safe: no database, no server code.
 *
 * Every business keeps its books in ONE currency (Business.currency), fixed
 * once it has records. Anything else — a stone's asking price in USD, a sale
 * paid in baht at a show — is an amount in that other currency PLUS the rate
 * used, and is always stored converted into the business's own currency too,
 * so totals, the ledger and reports only ever add up like with like.
 *
 * A rate is always "how much of the business's currency ONE unit of the other
 * currency is worth" (LKR books, USD price → about 333).
 */
export const CURRENCY_CODES = ["USD", "THB", "LKR", "EUR", "GBP", "HKD", "INR", "CNY", "JPY", "SGD", "AED", "AUD", "CHF"] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

export const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  USD: "US dollar",
  THB: "Thai baht",
  LKR: "Sri Lankan rupee",
  EUR: "Euro",
  GBP: "British pound",
  HKD: "Hong Kong dollar",
  INR: "Indian rupee",
  CNY: "Chinese yuan",
  JPY: "Japanese yen",
  SGD: "Singapore dollar",
  AED: "UAE dirham",
  AUD: "Australian dollar",
  CHF: "Swiss franc",
};

export const DEFAULT_CURRENCY: CurrencyCode = "LKR";

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && (CURRENCY_CODES as readonly string[]).includes(value);
}

/** For values that come out of the database, where the column is plain text. */
export function asCurrency(value: string | null | undefined): CurrencyCode {
  return isCurrencyCode(value) ? value : DEFAULT_CURRENCY;
}

/** Two decimals everywhere (the books are kept to two), except yen, which has none. */
export function roundMoney(amount: number, currency: CurrencyCode): number {
  const factor = currency === "JPY" ? 1 : 100;
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

/** Largest rate anyone can enter; far above any real pair here, and keeps a slipped decimal out of the books. */
export const MAX_RATE = 100_000;

export function isUsableRate(rate: unknown): rate is number {
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0 && rate <= MAX_RATE;
}

/** Other currency → the business's currency. */
export function toBook(amount: number, rate: number, book: CurrencyCode): number {
  return roundMoney(amount * rate, book);
}

/** The business's currency → another. */
export function fromBook(amount: number, rate: number, other: CurrencyCode): number {
  return roundMoney(amount / rate, other);
}

/** Gold and silver are published in the same daily file, as troy ounces per US dollar. Never a currency anyone can price or pay in. */
export const METAL_CODES = ["XAU", "XAG"] as const;
export type MetalCode = (typeof METAL_CODES)[number];
export type RateCode = CurrencyCode | MetalCode;
export const RATE_CODES: readonly RateCode[] = [...CURRENCY_CODES, ...METAL_CODES];

/** Units of each currency (ounces of each metal) that one US dollar buys, as published for one day. */
export type UsdRates = Partial<Record<RateCode, number>>;

/** How much `to` one unit of `from` is worth, or null when either rate is missing. */
export function crossRate(from: RateCode, to: CurrencyCode, usd: UsdRates): number | null {
  if (from === to) return 1;
  const a = from === "USD" ? 1 : usd[from];
  const b = to === "USD" ? 1 : usd[to];
  if (!a || !b) return null;
  return b / a;
}

/** Six significant digits: enough for any pair, short enough to read and to type. */
export function tidyRate(rate: number): number {
  return Number(rate.toPrecision(6));
}

export function formatRate(rate: number): string {
  return tidyRate(rate).toLocaleString("en-US", { maximumSignificantDigits: 6 });
}

type PricedItem = {
  sellingPrice: number;
  tradePrice?: number | null;
  priceCurrency: string | null;
  sellingPriceCurrency: number | null;
  tradePriceCurrency?: number | null;
};
export type Price = { amount: number; currency: CurrencyCode };

/** The price the owner actually set: in the stone's own price currency when it has one, else in the books' currency. */
export function askingPrice(item: PricedItem, book: CurrencyCode): Price {
  if (isCurrencyCode(item.priceCurrency) && item.sellingPriceCurrency !== null) {
    return { amount: item.sellingPriceCurrency, currency: item.priceCurrency };
  }
  return { amount: item.sellingPrice, currency: book };
}

/** The dealer price, the same way. Null = none set. */
export function dealerPrice(item: PricedItem, book: CurrencyCode): Price | null {
  if (isCurrencyCode(item.priceCurrency)) {
    return item.tradePriceCurrency == null ? null : { amount: item.tradePriceCurrency, currency: item.priceCurrency };
  }
  return item.tradePrice == null ? null : { amount: item.tradePrice, currency: book };
}
