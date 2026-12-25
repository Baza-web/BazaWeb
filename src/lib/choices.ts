import type { Price } from "./currency";

/**
 * One design in several metals or sizes: a buyer picks one when ordering.
 * The item keeps two lists of the same length, the names and what each costs
 * in the currency of its asking price, which is the lowest of them.
 */
export type Choice = { name: string; price: Price | null };

type Lists = { choiceNames: string[]; choicePrices: number[] };

/**
 * What a buyer can pick. The prices only count while the asking price is still
 * the lowest of them: if somebody has typed another price since, that one
 * holds for every choice. `asked` null = "Price on request", for all of them.
 */
export function choicesOf(item: Lists, asked: Price | null): Choice[] {
  const { choiceNames: names, choicePrices: prices } = item;
  const fresh = asked !== null && prices.length === names.length && prices.length > 0 && Math.min(...prices) === asked.amount;
  return names.map((name, i) => ({ name, price: asked && (fresh ? { amount: prices[i], currency: asked.currency } : asked) }));
}

/** What the buyer saw when the page was made; an order at another price than this is refused. */
export const priceSeen = (price: Price, choices: Choice[]) => [`${price.amount} ${price.currency}`, ...choices.map((c) => `${c.name} ${c.price?.amount}`)].join("|");

/** The price shown is only where it starts. */
export const startsAt = (choices: Choice[]) => choices.some((c) => c.price?.amount !== choices[0].price?.amount);
