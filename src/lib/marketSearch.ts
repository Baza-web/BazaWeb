import type { ItemCategory } from "@prisma/client";
import type { Price } from "./currency";
import { colourDistance, colourParam, gemColour, parseColour, type GemColour } from "./gemColour";
import { statedUntreated } from "./gemDetails";

/**
 * How buyers find something on the marketplace: categories, search words,
 * filters and order. No database here, so it can be tested on its own.
 */
export const MARKET_CATEGORIES = [
  { slug: "gemstones", label: "Gemstones", category: "LOOSE_STONE", words: ["gem", "gemstone", "stone", "loose"] },
  { slug: "rings", label: "Rings", category: "RING", words: ["ring"] },
  { slug: "necklaces", label: "Necklaces", category: "NECKLACE", words: ["necklace", "chain"] },
  { slug: "pendants", label: "Pendants", category: "PENDANT", words: ["pendant"] },
  { slug: "earrings", label: "Earrings", category: "EARRING", words: ["earring", "stud"] },
  { slug: "bracelets", label: "Bracelets", category: "BRACELET", words: ["bracelet"] },
  { slug: "bangles", label: "Bangles", category: "BANGLE", words: ["bangle"] },
  { slug: "other", label: "Other pieces", category: "OTHER", words: [] },
] as const satisfies readonly { slug: string; label: string; category: ItemCategory; words: readonly string[] }[];

export type MarketCategory = (typeof MARKET_CATEGORIES)[number];
export const categoryLabel = (category: string) => MARKET_CATEGORIES.find((c) => c.category === category)?.label ?? "Other pieces";

export const MARKET_SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "price-low", label: "Price: low to high" },
  { value: "price-high", label: "Price: high to low" },
  { value: "carat", label: "Largest stone first" },
] as const;
export type MarketSort = (typeof MARKET_SORTS)[number]["value"];

/** Both ends count: a stone of exactly 3 ct is found under "2 to 3 ct" and under "3 to 5 ct". */
export const WEIGHTS = [
  { value: "0-1", label: "under 1 ct", from: 0, to: 0.999 },
  { value: "1-2", label: "1 to 2 ct", from: 1, to: 2 },
  { value: "2-3", label: "2 to 3 ct", from: 2, to: 3 },
  { value: "3-5", label: "3 to 5 ct", from: 3, to: 5 },
  { value: "5", label: "5 ct and over", from: 5, to: Infinity },
] as const;
export type Weight = (typeof WEIGHTS)[number];

export type MarketQuery = {
  q: string;
  category: MarketCategory | null;
  colour: GemColour | null;
  weight: Weight | null;
  untreated: boolean;
  certified: boolean;
  min: number | null;
  max: number | null;
  sort: MarketSort;
  page: number;
  /** "See everything": the whole list, where the bare address would show the front page. */
  all: boolean;
};

type RawParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
function amount(value: string): number | null {
  const n = Number(value.replace(/[,\s]/g, ""));
  return value.trim() && Number.isFinite(n) && n > 0 && n < 1e12 ? n : null;
}

/** Anything in the address that isn't understood is ignored, never an error page. */
export function parseMarketQuery(params: RawParams): MarketQuery {
  const page = Math.floor(Number(one(params.page)));
  return {
    q: one(params.q).replace(/\s+/g, " ").trim().slice(0, 80),
    category: MARKET_CATEGORIES.find((c) => c.slug === one(params.category)) ?? null,
    colour: parseColour(one(params.colour)),
    weight: WEIGHTS.find((w) => w.value === one(params.weight)) ?? null,
    untreated: one(params.untreated) === "1",
    certified: one(params.certified) === "1",
    min: amount(one(params.min)),
    max: amount(one(params.max)),
    sort: MARKET_SORTS.find((s) => s.value === one(params.sort))?.value ?? "newest",
    page: page >= 1 && page <= 1000 ? page : 1,
    all: one(params.all) === "1",
  };
}

/** Is the buyer looking for something, or only visiting the front page? */
export const isSearching = (q: MarketQuery) => Boolean(q.q || q.category || q.colour || q.weight || q.untreated || q.certified || q.min || q.max || q.all);

/** The address of the same search with something changed. A change other than the page goes back to page 1. */
export function marketHref(base: string, query: MarketQuery, change: Partial<MarketQuery> = {}): string {
  const next = { ...query, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.category) params.set("category", next.category.slug);
  if (next.colour) params.set("colour", colourParam(next.colour));
  if (next.weight) params.set("weight", next.weight.value);
  if (next.untreated) params.set("untreated", "1");
  if (next.certified) params.set("certified", "1");
  if (next.min) params.set("min", String(next.min));
  if (next.max) params.set("max", String(next.max));
  if (next.sort !== "newest") params.set("sort", next.sort);
  if (next.all) params.set("all", "1");
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/** Search words, without a plural "s" so "sapphires" finds "Sapphire"; every word must be found somewhere on the piece. */
export function searchWords(q: string): string[] {
  return q.toLowerCase().split(/[\s,]+/).filter(Boolean).slice(0, 6).map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
}

export function categoriesForWord(word: string): ItemCategory[] {
  return MARKET_CATEGORIES.filter((c) => (c.words as readonly string[]).includes(word)).map((c) => c.category);
}

type Sortable = { price: Price | null; caratWeight: number | null; createdAt: Date; certificates: unknown[]; treatment: string | null; color: string | null; gemstoneType: string | null; name: string };

/**
 * Filters and orders what the database found. `price` is null when the seller
 * chose "Price on request": such a piece is left out of a price range and goes
 * last when sorted by price, so its position never gives the price away.
 * With a colour chosen, the closest come first unless another order was asked for.
 */
export function arrangeListings<T extends Sortable>(listings: T[], query: MarketQuery, amountOf: (price: Price) => number | null): T[] {
  const ranged = query.min !== null || query.max !== null;
  const rows = listings
    .map((item) => ({ item, value: item.price ? amountOf(item.price) : null, off: query.colour ? colourDistance(query.colour, gemColour(item)) : 0 }))
    .filter(({ item, value, off }) => {
      if (off === null) return false;
      if (query.weight && !(item.caratWeight && item.caratWeight >= query.weight.from && item.caratWeight <= query.weight.to)) return false;
      if (query.untreated && !statedUntreated(item.treatment)) return false;
      if (query.certified && item.certificates.length === 0) return false;
      if (!ranged) return true;
      return value !== null && value >= (query.min ?? 0) && value <= (query.max ?? Infinity);
    });
  const newest = (a: T, b: T) => b.createdAt.getTime() - a.createdAt.getTime();
  const by = (key: (row: (typeof rows)[number]) => number | null, direction: 1 | -1) => (a: (typeof rows)[number], b: (typeof rows)[number]) => {
    const [x, y] = [key(a), key(b)];
    if (x === null || y === null) return x === y ? newest(a.item, b.item) : x === null ? 1 : -1;
    return (x - y) * direction || newest(a.item, b.item);
  };
  if (query.sort === "price-low") rows.sort(by((r) => r.value, 1));
  else if (query.sort === "price-high") rows.sort(by((r) => r.value, -1));
  else if (query.sort === "carat") rows.sort(by((r) => r.item.caratWeight, -1));
  else rows.sort((a, b) => a.off! - b.off! || newest(a.item, b.item));
  return rows.map((r) => r.item);
}

/** Pieces kept aside: item ids on the visitor's own device, nothing else. */
export const SAVED_COOKIE = "gemlog_saved";
export const MAX_SAVED = 60;
/** Sent in the browser when that list changes, with the new number of pieces. */
export const KEPT_EVENT = "gemlog:kept";
export function parseSaved(value: string | undefined): string[] {
  return [...new Set((value ?? "").split(".").filter((id) => /^[a-z0-9]{10,40}$/.test(id)))].slice(0, MAX_SAVED);
}
