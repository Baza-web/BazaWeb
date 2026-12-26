/**
 * The short menu for gem traders (Business.simpleMenu): the pages a person
 * with a stock of stones uses every day stay in the menu, the rest moves
 * under "More". Nothing is switched off: this decides where a link is shown,
 * never who may open a page (each page checks that itself).
 */
const EVERY_DAY = new Set([
  "/dashboard",
  "/inventory",
  "/inventory/marketplace",
  "/inventory/marketplace/brands",
  "/inventory/where",
  "/inventory/booths",
  "/trade",
  "/certification",
  "/market-orders",
  "/customers",
  "/sales",
  "/brokers",
  "/settings",
  "/platform-admin",
  "/platform-admin/support",
]);

type Entry = { href: string; external?: boolean };

/** Marks the entries that belong under "More". Links that leave the app were switched on by the business itself, so they stay. */
export function withSimpleMenu<T extends Entry>(items: T[]): (T & { more?: boolean })[] {
  return items.map((item) => (item.external || EVERY_DAY.has(item.href) ? item : { ...item, more: true }));
}

/** Everyday entries first, then the ones under "More"; each keeps its own order. */
export function splitMenu<T extends { more?: boolean }>(items: T[]): { main: T[]; more: T[] } {
  return { main: items.filter((i) => !i.more), more: items.filter((i) => i.more) };
}
