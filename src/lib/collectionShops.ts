/**
 * A shop for every collection of a Shopify store: which ones are ticked at
 * first, whose shop they become, and in what order they are opened. No
 * database here, so it can be tested on its own. The owner decides in the end;
 * only food can't be ticked, because the marketplace is for gems and jewellery.
 */
export type StoreCollection = { handle: string; title: string; count: number | null };
export type OwnBrand = { id: string; name: string };

/** Tea and spices, whatever the collection or the product is called. */
export const isFoodName = (name: string) => /\b(teas?|spices?|herbs?)\b/i.test(name) && !/\btea ?(rose|coloured|colored)\b/i.test(name);

/** These say how a store shows its products, not what kind they are, so their pieces are in other collections too. */
const LISTS: [RegExp, string][] = [
  [/\b(best ?-?sell(ers?|ing)|trending|popular|new arrivals?|just in|featured)\b/i, "A list of favourites: its pieces are in the other shops."],
  [/\b(shop all|all products|sale|deals?|offers?|clearance)\b/i, "A mix of everything: its pieces are in the other shops."],
  [/^for (her|him|men|women)$/i, "A gift list: its pieces are in the other shops."],
  [/\b(drafts?|test|hidden)\b/i, "It looks unfinished."],
  [/\bgift (vouchers?|cards?)\b/i, "Vouchers are used in your own store, not here."],
  [/\bauctions?\b/i, "The marketplace has no auctions yet."],
  [/\b(wholesale|b2b)\b/i, "Trade prices: everybody can read them on the marketplace."],
  [/\b(design book|catalogue|lookbook)\b/i, "Designs, not finished pieces."],
  [/\bsupplies\b/i, "A mixed list: its pieces are in the other shops."],
];

export type Advice = { tick: boolean; never: boolean; why: string | null };

export function adviceFor({ title, handle, count }: StoreCollection): Advice {
  if (isFoodName(title) || isFoodName(handle.replace(/-/g, " "))) return { tick: false, never: true, why: "Tea and spices stay off the marketplace." };
  if (count === 0) return { tick: false, never: false, why: "It is empty." };
  const list = LISTS.find(([name]) => name.test(title));
  return { tick: !list, never: false, why: list?.[1] ?? null };
}

const plain = (s: string) => s.toLowerCase().replace(/[’'`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Which of them go into a brand the business has already: the one with the
 * same name, else the biggest one whose address starts with the brand's name
 * ("silver-boutique-collection" → Silver Boutique). By collection handle.
 */
export function shopsWeHave(collections: StoreCollection[], brands: OwnBrand[]): Map<string, OwnBrand> {
  const found = new Map<string, OwnBrand>();
  for (const brand of brands) {
    const name = plain(brand.name);
    if (name.length < 3) continue;
    const same = collections.find((c) => plain(c.title) === name);
    const starts = collections.filter((c) => !found.has(c.handle) && adviceFor(c).tick && `${plain(c.handle)} `.startsWith(`${name} `)).sort((a, b) => (b.count ?? 0) - (a.count ?? 0))[0];
    const its = same ?? starts;
    if (its && !found.has(its.handle)) found.set(its.handle, brand);
  }
  return found;
}

/**
 * In what order they are opened. A piece is in one shop only, the one that was
 * opened first, so the smallest go first: a Padparadscha is in "Padparadscha
 * Sapphire", and "Sapphire" gets what is left. But a brand the business has
 * already comes before the parts of its own collection ("Maison Dor" before
 * "Maison D'or Rings"), or those would empty it.
 */
export function openingOrder<T extends StoreCollection>(collections: T[], ours: Map<string, OwnBrand>): T[] {
  const smallest = [...collections].sort((a, b) => (a.count ?? Infinity) - (b.count ?? Infinity) || a.title.localeCompare(b.title));
  const order: T[] = [];
  for (const c of smallest) {
    if (order.includes(c)) continue;
    const whole = ours.has(c.handle) ? undefined : smallest.find((o) => ours.has(o.handle) && `${plain(c.handle)} `.startsWith(`${plain(ours.get(o.handle)!.name)} `));
    if (whole && !order.includes(whole)) order.push(whole);
    order.push(c);
  }
  return order;
}
