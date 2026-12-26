/**
 * The collections of a Shopify store in the business's shops: which ones are
 * ticked at first, which shop each goes into, and in what order. No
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

/** Where a collection goes: the business's own shop, a new shop with the collection's name, or one of its brands (its id). */
export const MAIN_SHOP = "main";
export const OWN_SHOP = "own";

const JEWELLERY = /\b(jewell?(e?ry)?|rings?|necklaces?|earrings?|bracelets?|bangles?|pendants?|chains?|anklets?|charms?|cufflinks?)\b/i;
const STONES = /\b(gem(stone)?s?|stones?|sapphires?|padparadscha|rub(y|ies)|spinels?|alexandrites?|chrysoberyls?|emeralds?|garnets?|topaz|tourmalines?|zircons?|moonstones?|aquamarines?|amethysts?|semi ?precious)\b/i;
const PERSONAL = /\b(personali[sz]ed|names?|initials?|engraved|fingerprints?|photos?|birthstones?|lockets?)\b/i;
/**
 * What the owner said each brand is for (25 Dec 2026): loose gems in Gem
 * Boutique, made-for-you pieces in Silver Boutique, ready-made ones in the
 * main shop. Such a brand gets its kind, not every collection that has its
 * name in the address.
 */
const KINDS: Record<string, (words: string) => boolean> = {
  gemboutique: (w) => STONES.test(w) && !JEWELLERY.test(w),
  ceylongemboutique: (w) => STONES.test(w) && !JEWELLERY.test(w),
  silverboutique: (w) => PERSONAL.test(w),
};

/** The shop a collection goes into when the shops are the brands. The owner can change each one. */
export function brandFor({ title, handle }: StoreCollection, brands: OwnBrand[]): string {
  const name = `${plain(title)} `;
  const address = `${plain(handle)} `;
  const kind = (b: OwnBrand) => KINDS[plain(b.name).replace(/ /g, "")];
  const named = brands.find((b) => plain(b.name).length >= 3 && (name.startsWith(`${plain(b.name)} `) || (!kind(b) && address.startsWith(`${plain(b.name)} `))));
  return (named ?? brands.find((b) => kind(b)?.(name + address)))?.id ?? MAIN_SHOP;
}

/**
 * In what order they are brought in then. First what the owner gave a shop of
 * its own, then the brands, the smallest first, and the main shop gets what is
 * left. Inside one shop the biggest goes first: "Gemstones" brings the rubies
 * along, and "Ruby" needs no reading of its own later.
 */
export function brandOrder<T extends StoreCollection>(collections: T[], goes: (c: T) => string): T[] {
  const size = (c: T) => c.count ?? 0;
  const biggest = (shop: string) => Math.max(...collections.filter((c) => goes(c) === shop).map(size));
  const rank = (shop: string) => (shop === OWN_SHOP ? 0 : shop === MAIN_SHOP ? 2 : 1);
  return [...collections].sort((a, b) => {
    const [x, y] = [goes(a), goes(b)];
    if (x === y) return (x === OWN_SHOP ? size(a) - size(b) : size(b) - size(a)) || a.title.localeCompare(b.title);
    return rank(x) - rank(y) || biggest(x) - biggest(y) || x.localeCompare(y);
  });
}
