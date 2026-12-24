import "server-only";
import { cache } from "react";
import { Prisma } from "@prisma/client";
import { unscopedDb } from "./db";
import { asCurrency, crossRate, CURRENCY_CODES, isUsableRate, METAL_CODES, tidyRate, type CurrencyCode, type RateCode } from "./currency";
import { metalPrices, parseRateFile, readHeld, readUsdRates, withoutJumps, type LatestRates, type PublishedRates, type RateTable } from "./rateMath";

/**
 * Exchange rates. One set of published rates a day for everyone
 * (ExchangeRateDay), plus each business's own typed rates, which win
 * (BusinessExchangeRate). Nothing here calls the internet except
 * refreshPublishedRates, run by the app itself through the day
 * (src/instrumentation.ts), by the Owner's "Update now" and by the cron route:
 * no other page waits for a rate, and if the source is down the last good day
 * stays in use, always shown with its date.
 *
 * Every function that touches a business's data names the business itself, so
 * it behaves the same from a page, a public page and the cron.
 */

/** Free daily rates (public domain), no account needed. The second address is the same data from another host. */
const DEFAULT_SOURCES = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
  "https://latest.currency-api.pages.dev/v1/currencies/usd.json",
];

export const publishedRates = cache(async (): Promise<LatestRates | null> => {
  const [row, before] = await unscopedDb.exchangeRateDay.findMany({ orderBy: { day: "desc" }, take: 2 });
  if (!row) return null;
  const previous = before ? { day: before.day, perUsd: readUsdRates(before.perUsd) } : null;
  return { day: row.day, perUsd: readUsdRates(row.perUsd), fetchedAt: row.fetchedAt, previous };
});

export async function ratesForBusiness(businessId: string, book: CurrencyCode): Promise<RateTable> {
  const [published, own] = await Promise.all([
    publishedRates(),
    unscopedDb.businessExchangeRate.findMany({ where: { businessId } }),
  ]);
  const rates: RateTable["rates"] = {};
  for (const code of CURRENCY_CODES) {
    if (code === book) continue;
    const typed = own.find((r) => r.currency === code);
    if (typed && isUsableRate(typed.rate)) rates[code] = { rate: typed.rate, source: "own" };
    else {
      const cross = published ? crossRate(code, book, published.perUsd) : null;
      const before = published?.previous ? crossRate(code, book, published.previous.perUsd) : null;
      if (cross) rates[code] = { rate: tidyRate(cross), source: "published", ...(before ? { change: cross / before - 1 } : {}) };
    }
  }
  return { book, day: published?.day ?? null, fetchedAt: published?.fetchedAt ?? null, previousDay: published?.previous?.day ?? null, rates };
}

/** Everything on the "Today's prices" card. */
export async function todaysPrices(businessId: string, book: CurrencyCode) {
  const [published, table] = await Promise.all([publishedRates(), ratesForBusiness(businessId, book)]);
  return { table, metals: metalPrices(published, table) };
}

/**
 * Stones priced in another currency keep their real price; the converted copy
 * every list and total uses (sellingPrice, tradePrice) follows the rates.
 * Sold stones are left as they were. updatedAt is not touched: nobody edited
 * them, and "newest first" must not reshuffle every night.
 */
export async function repriceItems(businessId: string, table: RateTable): Promise<number> {
  const digits = table.book === "JPY" ? 0 : 2;
  let changed = 0;
  for (const [currency, r] of Object.entries(table.rates)) {
    changed += await unscopedDb.$executeRaw(Prisma.sql`
      UPDATE "InventoryItem"
      SET "sellingPrice" = ROUND(("sellingPriceCurrency" * ${r!.rate})::numeric, ${digits}::int)::double precision,
          "tradePrice" = ROUND(("tradePriceCurrency" * ${r!.rate})::numeric, ${digits}::int)::double precision
      WHERE "businessId" = ${businessId} AND "priceCurrency" = ${currency}
        AND "sellingPriceCurrency" IS NOT NULL AND "status" <> 'SOLD'`);
  }
  return changed;
}

/**
 * The books' currency can only change while no amount has been recorded in
 * it: the numbers already stored would silently change meaning.
 */
export async function bookCurrencyLocked(businessId: string): Promise<boolean> {
  const where = { businessId };
  const found = await Promise.all([
    unscopedDb.inventoryItem.findFirst({ where, select: { id: true } }),
    unscopedDb.sale.findFirst({ where, select: { id: true } }),
    unscopedDb.ledgerEntry.findFirst({ where, select: { id: true } }),
    unscopedDb.journalEntry.findFirst({ where, select: { id: true } }),
    unscopedDb.purchaseOrder.findFirst({ where, select: { id: true } }),
    unscopedDb.expense.findFirst({ where, select: { id: true } }),
    unscopedDb.repairOrder.findFirst({ where, select: { id: true } }),
    unscopedDb.order.findFirst({ where, select: { id: true } }),
    unscopedDb.payrollRun.findFirst({ where, select: { id: true } }),
    unscopedDb.asset.findFirst({ where, select: { id: true } }),
    unscopedDb.tour.findFirst({ where, select: { id: true } }),
    unscopedDb.budget.findFirst({ where, select: { id: true } }),
    unscopedDb.cashDrawerSession.findFirst({ where, select: { id: true } }),
    unscopedDb.staff.findFirst({ where: { businessId, baseSalary: { not: null } }, select: { id: true } }),
  ]);
  return found.some(Boolean);
}

function sources(): string[] {
  const own = process.env.EXCHANGE_RATE_URL;
  return own ? [own] : DEFAULT_SOURCES;
}

export type RefreshResult = { ok: true; day: string; held: RateCode[]; businesses: number; itemsRepriced: number } | { ok: false; reason: string };

export async function refreshPublishedRates(): Promise<RefreshResult> {
  let fresh: PublishedRates | null = null;
  let reason = "No exchange rate source answered.";
  for (const url of sources()) {
    try {
      const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (!res.ok) {
        reason = `The exchange rate source answered ${res.status}.`;
        continue;
      }
      fresh = parseRateFile(await res.json());
      if (fresh) break;
      reason = "The exchange rate source sent something unexpected.";
    } catch {
      reason = "The exchange rate source could not be reached.";
    }
  }
  if (!fresh) return { ok: false, reason };
  // A date from the future would stay "latest" forever.
  if (fresh.day.getTime() > Date.now() + 36 * 3600_000) return { ok: false, reason: "The exchange rate source sent a date in the future." };

  const last = await unscopedDb.exchangeRateDay.findFirst({ where: { day: { lt: fresh.day } }, orderBy: { day: "desc" } });
  const { perUsd, held } = withoutJumps(fresh.perUsd, last ? readUsdRates(last.perUsd) : null, last ? readHeld(last.perUsd) : {});
  const stored = { ...perUsd, held };
  await unscopedDb.exchangeRateDay.upsert({
    where: { day: fresh.day },
    create: { day: fresh.day, perUsd: stored },
    update: { perUsd: stored, fetchedAt: new Date() },
  });

  const businesses = await unscopedDb.business.findMany({
    where: { inventoryItems: { some: { priceCurrency: { not: null }, status: { not: "SOLD" } } } },
    select: { id: true, currency: true },
  });
  let itemsRepriced = 0;
  for (const b of businesses) itemsRepriced += await repriceItems(b.id, await ratesForBusiness(b.id, asCurrency(b.currency)));
  return { ok: true, day: fresh.day.toISOString().slice(0, 10), held: Object.keys(held) as RateCode[], businesses: businesses.length, itemsRepriced };
}

/** Fetches new rates unless the ones we have were fetched less than `minutes` ago. */
export async function refreshRatesOlderThan(minutes: number): Promise<RefreshResult | "fresh"> {
  const last = await unscopedDb.exchangeRateDay.findFirst({ orderBy: { fetchedAt: "desc" }, select: { fetchedAt: true, perUsd: true } });
  if (last) {
    // Rates saved before gold and silver were kept: don't make them wait half a day.
    const have = readUsdRates(last.perUsd);
    const wait = METAL_CODES.every((metal) => have[metal]) ? minutes : Math.min(minutes, 10);
    if (Date.now() - last.fetchedAt.getTime() < wait * 60_000) return "fresh";
  }
  return refreshPublishedRates();
}
