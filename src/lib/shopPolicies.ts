import type { ReturnRules } from "./marketTrustRules";

/**
 * What a shop tells its marketplace buyers before they order: how it is paid,
 * how it sends, sending back (marketTrustRules.ts) and its own terms. Plain
 * rules and words, no database. An order keeps a copy of what was promised.
 */

/** Never store a label: the shop's row and MarketCheckout hold these keys. */
export const PAY_WAYS = [
  { key: "BANK", label: "Bank transfer" },
  { key: "CARD", label: "Visa or Mastercard" },
  { key: "KOKO", label: "Koko, pay later" },
  { key: "PAYPAL", label: "PayPal" },
  { key: "WISE", label: "Wise" },
  { key: "CASH", label: "Cash, when you meet" },
] as const;
/** What a Shopify checkout can offer. */
export const CHECKOUT_WAYS = PAY_WAYS.filter((w) => w.key !== "WISE" && w.key !== "CASH");

/** Only ways we know, each once, in our order. */
export const typedPayWays = (typed: readonly unknown[]): string[] => PAY_WAYS.filter((w) => typed.includes(w.key)).map((w) => w.key);
export const payWayNames = (keys: readonly string[]): string[] => PAY_WAYS.filter((w) => keys.includes(w.key)).map((w) => w.label);

export const POLICY_LENGTH = 2000;

export type ShopPolicies = ReturnRules & { payWays: string[]; deliveryPolicy: string | null; shopTerms: string | null };

/** The columns of Business, for a query. */
export const SHOP_POLICIES = { returnDays: true, returnShopPays: true, returnNote: true, payWays: true, deliveryPolicy: true, shopTerms: true } as const;
export const policiesOf = ({ returnDays, returnShopPays, returnNote, payWays, deliveryPolicy, shopTerms }: ShopPolicies): ShopPolicies => ({ returnDays, returnShopPays, returnNote, payWays, deliveryPolicy, shopTerms });

/** All of it as one word to send along with an order, to notice that it changed while the buyer was reading. */
export const shopPromise = (p: ShopPolicies) => JSON.stringify(Object.values(policiesOf(p)));

/** What a buyer reads about paying. `ours` = at the marketplace's own checkout, for every shop. */
export function payWords({ ours, ways }: { ours: boolean; ways: readonly string[] }): string {
  const names = payWayNames(ways).join("; ");
  if (ours) return `You pay on GemLog Marketplace, after the shop has said yes${names && `. You can use: ${names}`}.`;
  return names ? `You pay the shop itself, after it has said yes. It takes: ${names}.` : "You pay the shop itself, after it has said yes. It hasn't said which ways it takes: ask before you order.";
}
export const NO_DELIVERY_WORDS = "This shop hasn't written how it sends. It tells you the cost before you pay.";
/** Under the shop's own words, always. */
export const LAW_FIRST = "These are the shop's own words. They can't take away a right the law gives you, and they don't change what GemLog Marketplace asks of every shop.";
