import { crossRate, isUsableRate, METAL_CODES, RATE_CODES, roundMoney, type CurrencyCode, type MetalCode, type UsdRates } from "./currency";

/** The arithmetic behind exchangeRates.ts, free of database and network so the unit tests can run it. */

export type PublishedRates = { day: Date; perUsd: UsdRates };
/** The newest day's rates, when they were fetched, and the day before to compare with. */
export type LatestRates = PublishedRates & { fetchedAt: Date; previous: PublishedRates | null };

export function readUsdRates(value: unknown): UsdRates {
  const out: UsdRates = {};
  if (!value || typeof value !== "object") return out;
  for (const code of RATE_CODES) {
    const rate = (value as Record<string, unknown>)[code];
    if (isUsableRate(rate)) out[code] = rate;
  }
  return out;
}

export type BusinessRate = {
  /** How much of the business's own currency one unit is worth. */
  rate: number;
  /** "own" = typed by the owner; "published" = the day's published rate. */
  source: "own" | "published";
  /** Published rates only: how much it moved since `previousDay`, 0.01 = up 1%. */
  change?: number;
};
export type RateTable = {
  book: CurrencyCode;
  /** The day the published rates are from; null when none were ever fetched. */
  day: Date | null;
  fetchedAt?: Date | null;
  previousDay?: Date | null;
  rates: Partial<Record<CurrencyCode, BusinessRate>>;
};

/** Plain numbers for a browser-side form: currency → rate, without the ones nobody knows. */
export function rateNumbers(table: RateTable): Partial<Record<CurrencyCode, number>> {
  return Object.fromEntries(Object.entries(table.rates).map(([code, r]) => [code, r!.rate]));
}

export const GRAMS_PER_OUNCE = 31.1034768;

export type MetalPrice = {
  usdPerOunce: number;
  /** One gram of the pure metal, in the business's own currency. Not rounded: purities and weights are worked out from it. */
  perGram: number;
  /** How much the dollar price moved since the day before, 0.01 = up 1%. */
  change?: number;
};

/**
 * Gold and silver in the business's currency. Goes through the business's own
 * dollar rate when it has typed one, so the card never shows gold worked out
 * from a different dollar than the one beside it.
 */
export function metalPrices(published: LatestRates | null, table: RateTable): Partial<Record<MetalCode, MetalPrice>> {
  const out: Partial<Record<MetalCode, MetalPrice>> = {};
  const dollar = table.book === "USD" ? 1 : table.rates.USD?.rate;
  if (!published || !dollar) return out;
  for (const metal of METAL_CODES) {
    const usdPerOunce = crossRate(metal, "USD", published.perUsd);
    if (!usdPerOunce) continue;
    const before = published.previous ? crossRate(metal, "USD", published.previous.perUsd) : null;
    out[metal] = { usdPerOunce, perGram: (usdPerOunce * dollar) / GRAMS_PER_OUNCE, ...(before ? { change: usdPerOunce / before - 1 } : {}) };
  }
  return out;
}

/** The source's JSON is { "date": "2026-12-23", "usd": { "thb": 34.15, … } }. */
export function parseRateFile(body: unknown): PublishedRates | null {
  if (!body || typeof body !== "object") return null;
  const { date, usd } = body as { date?: unknown; usd?: unknown };
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !usd || typeof usd !== "object") return null;
  const upper = Object.fromEntries(Object.entries(usd).map(([code, rate]) => [code.toUpperCase(), rate]));
  const perUsd = readUsdRates(upper);
  const day = new Date(`${date}T00:00:00Z`);
  // A file without these three is not the file we expect.
  if (Number.isNaN(day.getTime()) || !perUsd.THB || !perUsd.LKR || !perUsd.EUR) return null;
  return { day, perUsd };
}

/** Figures the day before that were not believed (see withoutJumps). */
export function readHeld(value: unknown): UsdRates {
  return readUsdRates((value as { held?: unknown } | null)?.held);
}

/** A currency or metal that seems to have moved more than this in one day is not believed at once. */
const MAX_JUMP = 0.25;
const moved = (before: number, now: number) => Math.abs(now / before - 1) > MAX_JUMP;

/**
 * Keeps the previous figure for a currency that jumped more than MAX_JUMP —
 * most likely a mistake at the source — unless the day before already showed
 * the same new level, in which case it is real and accepted.
 */
export function withoutJumps(next: UsdRates, previous: UsdRates | null, heldBefore: UsdRates = {}): { perUsd: UsdRates; held: UsdRates } {
  const perUsd: UsdRates = { ...previous, ...next };
  const held: UsdRates = {};
  for (const code of RATE_CODES) {
    const before = previous?.[code];
    const now = next[code];
    if (!before || !now || !moved(before, now)) continue;
    const seenBefore = heldBefore[code];
    if (seenBefore && !moved(seenBefore, now)) continue;
    perUsd[code] = before;
    held[code] = now;
  }
  return { perUsd, held };
}

/** For the item form: what gets stored for a price typed in `currency`. */
export function pricedIn(
  currency: CurrencyCode,
  amounts: { selling: number; trade: number | null },
  table: RateTable,
): { data: { sellingPrice: number; tradePrice: number | null; priceCurrency: string | null; sellingPriceCurrency: number | null; tradePriceCurrency: number | null } } | { error: string } {
  if (currency === table.book) {
    return { data: { sellingPrice: amounts.selling, tradePrice: amounts.trade, priceCurrency: null, sellingPriceCurrency: null, tradePriceCurrency: null } };
  }
  const r = table.rates[currency];
  if (!r) return { error: `There is no exchange rate for ${currency} yet. The Owner can type one in Settings → Currency.` };
  return {
    data: {
      sellingPrice: roundMoney(amounts.selling * r.rate, table.book),
      tradePrice: amounts.trade === null ? null : roundMoney(amounts.trade * r.rate, table.book),
      priceCurrency: currency,
      sellingPriceCurrency: amounts.selling,
      tradePriceCurrency: amounts.trade,
    },
  };
}
