import "server-only";
import { cookies, headers } from "next/headers";
import { crossRate, isCurrencyCode, roundMoney, type CurrencyCode, type Price } from "./currency";
import { publishedRates } from "./exchangeRates";
import type { PublishedRates } from "./rateMath";
import { currencyForIp } from "./ipCurrency";
import { VIEWER_CURRENCY_COOKIE } from "./viewerCurrencyCookie";

/** The visitor's own address, as our nginx passes it on. */
async function visitorIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? null;
}

/** For sign-up: a suggestion the new owner confirms or changes, never applied by itself. */
export async function suggestedCurrency(): Promise<CurrencyCode | null> {
  return currencyForIp(await visitorIp());
}

export type ViewerMoney = { currency: CurrencyCode; rates: PublishedRates | null };

/** Which currency a visitor of a public page sees: their own choice if they made one, else a guess from their country, else US dollars. */
export async function viewerMoney(): Promise<ViewerMoney> {
  const [chosen, rates] = await Promise.all([cookies().then((c) => c.get(VIEWER_CURRENCY_COOKIE)?.value), publishedRates()]);
  return { currency: isCurrencyCode(chosen) ? chosen : ((await suggestedCurrency()) ?? "USD"), rates };
}

/** The visitor-currency figure next to a real price; null when it is the same currency or no rate is known. */
export function approxPrice(price: Price, viewer: ViewerMoney): Price | null {
  if (price.currency === viewer.currency || !viewer.rates || price.amount <= 0) return null;
  const rate = crossRate(price.currency, viewer.currency, viewer.rates.perUsd);
  if (!rate) return null;
  // Three figures: a rounded "approx." number, never mistaken for the price itself.
  const amount = roundMoney(price.amount * rate, viewer.currency);
  return { amount: amount >= 100 ? Number(amount.toPrecision(3)) : amount, currency: viewer.currency };
}


/** For sorting and price ranges: any price in the visitor's currency, or null when no rate is known. */
export function amountInViewerCurrency(price: Price, viewer: ViewerMoney): number | null {
  if (price.currency === viewer.currency) return price.amount;
  const rate = viewer.rates ? crossRate(price.currency, viewer.currency, viewer.rates.perUsd) : null;
  return rate ? price.amount * rate : null;
}
