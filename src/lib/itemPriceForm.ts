import type { CurrencyCode } from "./currency";
import { ratesForBusiness } from "./exchangeRates";
import { rateNumbers } from "./rateMath";

/** What the price fields of an item form need: the currencies this business can price in, and today's rates for the preview. */
export async function itemPriceRates(session: { businessId: string; currency: CurrencyCode }) {
  return rateNumbers(await ratesForBusiness(session.businessId, session.currency));
}
