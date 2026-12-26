import type { ItemCategory, ItemVisibility } from "@prisma/client";
import { isFoodName } from "./collectionShops";
import { cleanGemDetail, statedUntreated, type GemDetails } from "./gemDetails";

/**
 * Turns what a Shopify store shows the public into stock items, and decides
 * what has to change here. No database and no internet, so all of it can be
 * tested on its own; src/lib/shopifyShelf.ts does the reading and the saving.
 */

export type StoneDetails = GemDetails & { gemstoneType: string | null; caratWeight: number | null; cut: string | null; clarity: string | null; certification: string | null; metalType: string | null };
export const DETAIL_KEYS = ["gemstoneType", "caratWeight", "cut", "clarity", "certification", "color", "origin", "treatment", "dimensionsMm", "metalType"] as const satisfies readonly (keyof StoneDetails)[];

export type ShopifyPiece = {
  productId: string;
  /** The product's own number when its variants are choices of one piece. */
  variantId: string;
  handle: string;
  sku: string;
  name: string;
  /** Metals or sizes a buyer picks from, and what each costs (src/lib/choices.ts). */
  choiceNames: string[];
  choicePrices: number[];
  category: ItemCategory;
  price: number;
  images: string[];
  text: string | null;
  details: StoneDetails;
  available: boolean;
  listedAt: Date;
  /** What a buyer would read two ways: left out here, and told to the owner. */
  doubts: string[];
};

/** "https://www.example.com/collections/gemstones?page=2" or "example.com" → the parts. Null when it can't be a public web shop. */
export function storeAddress(typed: string): { store: string; collection: string | null } | null {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !isPublicHost(url.hostname) || url.port) return null;
  return { store: url.hostname, collection: url.pathname.match(/\/collections\/([a-z0-9][a-z0-9_-]{0,200})/i)?.[1]?.toLowerCase() ?? null };
}

/**
 * A name on the internet, never a number address or a name inside our own
 * network. Together with "https only" (an inside service has no certificate
 * for such a name) this keeps the server from being sent to itself.
 */
export function isPublicHost(host: string): boolean {
  return host.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) && !/\.(local|localhost|internal|intranet|lan|home|corp|test|invalid|example|onion)$/.test(host);
}

/** The tag an owner puts on a product to show that the store is theirs. */
export const proofTag = (slug: string) => `gemlog-${slug}`;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", times: "×" };

/** The words of a description, a line per paragraph. Only ever shown as text, never as a page. */
export function plainText(html: string): string {
  return html
    .slice(0, 60_000)
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|\/p|\/li|\/div|\/h\d|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? all;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 31 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
    })
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** "WEIGHT: 1.30 Carats" and its family. */
const SPEC = /^(stones?|gemstones?|materials?|metal|(?:total )?weight|dimensions?|measurements?|size|colou?r|cut|shape|shape ?\/ ?cut|treatments?|origin|clarity|certificat(?:e|ion))\s*:\s*(\S.*)$/i;
const MILLIMETRES = /^[\d.,\s×x*/–-]*\d[\d.,\s×x*/–-]*(mm\b[\s\d.,×x*/–-]*)*$/i;
const CT_IN_TEXT = /^(\d+(?:\.\d+)?)\s*(?:ct|cts|carats?)?\.?$/i;

function specs(text: string) {
  const said = new Map<string, string>();
  const rest: string[] = [];
  for (const line of text.split("\n")) {
    const found = line.match(SPEC);
    if (!found) {
      rest.push(line);
      continue;
    }
    const key = found[1].toLowerCase().replace(/^total /, "").replace("colour", "color").replace(/^shape ?\/ ?cut$|^shape$/, "cut").replace(/^(dimensions?|measurements?)$/, "size").replace("treatments", "treatment").replace("certification", "certificate").replace(/^(gem)?stones?$/, "stone").replace(/^materials?$/, "metal");
    const value = found[2].trim();
    // "Size: adjustable" or "Weight: 3 g" has no box of its own: it stays in the words.
    if ((key === "size" && !MILLIMETRES.test(value)) || (key === "weight" && !CT_IN_TEXT.test(value))) rest.push(line);
    else if (!said.has(key)) said.set(key, value);
  }
  return { said, prose: rest.join("\n") };
}

const short = (value: string | undefined, max = 60) => (value ? value.replace(/\s+/g, " ").trim().slice(0, max) || null : null);
const capital = (value: string | null) => (value ? value[0].toUpperCase() + value.slice(1) : null);

/** Carats, only when the number stands alone: "1.86/1.88ct" is two stones. */
function carats(text: string | undefined, unit: RegExp): number | null {
  const found = text?.match(unit);
  const n = found ? Number(found[1]) : NaN;
  return n > 0 && n < 100_000 ? n : null;
}
const CT_IN_NAME = /(?<![\d./])(\d+(?:\.\d+)?)\s*(?:ct|cts|carats?)\b/i;

/** Heated or not, in the marketplace's words. Null = these words don't settle it. */
function heat(words: string | undefined): "Unheated" | "Heated" | null {
  if (!words) return null;
  if (statedUntreated(words) || /^(none|totally|natural)?[\s(/–-]*(un-?heated|no heat|untreated)\b[^,;]*$/i.test(words)) return "Unheated";
  return /^(standard |normal |simple |traditional )?heat(ed)?( only| treatment)?\.?$/i.test(words) ? "Heated" : null;
}

/** Asked last, when nothing says what kind of jewellery it is. */
const GEM = /gem|stone|sapphire|corundum|rub(y|ies)|spinel|beryl|garnet|zircon|tourmaline|topaz|quartz|amethyst|citrine|emerald|aquamarine|alexandrite|peridot/i;
const KINDS: [RegExp, ItemCategory][] = [
  [/necklace|chain|choker/i, "NECKLACE"],
  [/earring|stud|hoop/i, "EARRING"],
  [/bracelet|anklet/i, "BRACELET"],
  [/bangle/i, "BANGLE"],
  [/pendant|locket/i, "PENDANT"],
  [/\brings?\b/i, "RING"],
];

/** A product's own type or name says what it is. Tags don't: a loose sapphire is tagged "engagement ring" too. */
function category(type: string, name: string, stone: boolean): ItemCategory {
  if (stone && !type) return "LOOSE_STONE";
  for (const text of [type, name]) for (const [words, kind] of KINDS) if (words.test(text)) return kind;
  return stone || GEM.test(type || name) ? "LOOSE_STONE" : "OTHER";
}

type RawVariant = { id?: unknown; title?: unknown; sku?: unknown; price?: unknown; available?: unknown };
type RawProduct = { id?: unknown; title?: unknown; handle?: unknown; body_html?: unknown; product_type?: unknown; created_at?: unknown; tags?: unknown; images?: unknown; variants?: unknown };

const word = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const number = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v) : "");
const MOST_PHOTOS = 12;
const TEXT_LENGTH = 2000;

/** What a store writes on tea and spices. They share a store with the gems, and stay off a marketplace for gems and jewellery. */
const FOOD_TAG = /^(((ceylon|black|green|white|herbal|organic|loose ?leaf|looseleaf|premium) )*tea|((natural|sri lankan|ceylon) )?spices|ceylon herbs)$/i;
const isFood = (title: string, type: string, tags: unknown) => /\b(ceylon|black|green|white|herbal) tea\b/i.test(title) || isFoodName(type) || (Array.isArray(tags) && tags.some((t) => typeof t === "string" && FOOD_TAG.test(t.trim())));

/** A product as the Storefront API gives it (src/lib/shopifyShelf.ts). */
export type StoreProduct = {
  id: string;
  handle: string;
  title: string;
  descriptionHtml: string;
  productType: string;
  createdAt: string;
  tags: string[];
  images: { nodes: { url: string }[] };
  variants: { nodes: { id: string; title: string; sku: string | null; availableForSale: boolean; price: { amount: string; currencyCode: string } }[] };
};

/** "gid://shopify/Product/123" is number 123. */
export const idIn = (gid: string) => gid.slice(gid.lastIndexOf("/") + 1);

/** The same product in the words of the store's own list and of its exports, which readProduct reads. */
export const rawProduct = (p: StoreProduct) => ({
  id: idIn(p.id),
  handle: p.handle,
  title: p.title,
  body_html: p.descriptionHtml,
  product_type: p.productType,
  created_at: p.createdAt,
  tags: p.tags,
  images: p.images.nodes.map((i) => ({ src: i.url })),
  variants: p.variants.nodes.map((v) => ({ id: idIn(v.id), title: v.title, sku: v.sku, price: v.price.amount, available: v.availableForSale })),
});

/** One product of the store's public list: an item for each thing in it that is sold separately. Empty when it isn't a product, or isn't a gem or jewellery. */
export function readProduct(raw: unknown): ShopifyPiece[] {
  const p = (raw ?? {}) as RawProduct;
  const productId = number(p.id);
  const title = word(p.title);
  const handle = word(p.handle);
  if (!/^\d+$/.test(productId) || !title || !handle || !Array.isArray(p.variants)) return [];

  const { said, prose } = specs(plainText(word(p.body_html)));
  const doubts: string[] = [];

  const inName = carats(title, CT_IN_NAME);
  const inText = carats(said.get("weight"), CT_IN_TEXT);
  let caratWeight = inText ?? inName;
  if (inName && inText && Math.abs(inName - inText) > 0.011) {
    doubts.push(`The name says ${inName} ct, the text says ${inText} ct`);
    caratWeight = null;
  }

  // "(UH)" and "(H)" at the end of a name are the trade's short way of saying it.
  const mark = title.match(/\(\s*(UH|H)\s*\)/)?.[1];
  const marked = mark ? (mark === "UH" ? "Unheated" : "Heated") : null;
  const written = said.get("treatment");
  const read = heat(written);
  let treatment = read ?? marked ?? cleanGemDetail("treatment", written);
  if (read && marked && read !== marked) {
    doubts.push(`The name says ${marked.toLowerCase()}, the text says “${written}”`);
    treatment = null;
  }

  const origin = said.get("origin");
  const kind = said.get("stone")?.replace(/^natural\s+/i, "").replace(/\s+carats?$/i, "");
  const details: StoneDetails = {
    gemstoneType: capital(short(kind)),
    caratWeight,
    cut: capital(short(said.get("cut")?.replace(/\s+cut$/i, ""))),
    clarity: short(said.get("clarity")),
    certification: short(said.get("certificate")),
    color: capital(cleanGemDetail("color", said.get("color"))),
    // "Earth-mined" is not a place. "Ceylon" and "Sri Lanka" are the same one, and buyers look for both words.
    origin: !origin || /mined|natural/i.test(origin) ? null : /^(ceylon|sri lanka|ceylon \(sri lanka\))$/i.test(origin) ? "Ceylon (Sri Lanka)" : cleanGemDetail("origin", origin),
    treatment,
    dimensionsMm: cleanGemDetail("dimensionsMm", said.get("size")),
    metalType: capital(short(said.get("metal")?.split(",")[0])),
  };
  const isStone = Boolean(caratWeight || inName || (said.has("stone") && said.has("weight")));
  if (!isStone && isFood(title, word(p.product_type), p.tags)) return [];

  const images = (Array.isArray(p.images) ? p.images : [])
    .map((i) => word((i as { src?: unknown })?.src))
    .filter((src) => src.length < 600 && /^https:\/\/cdn\.shopify\.com\//.test(src))
    .slice(0, MOST_PHOTOS);
  const created = new Date(word(p.created_at));
  const listedAt = Number.isNaN(created.getTime()) || created.getTime() > Date.now() ? new Date() : created;
  const name = title.replace(/\s*[-–]?\s*\(\s*(UH|H)\s*\)\s*$/, "").trim() || title;

  const variants = (p.variants as RawVariant[]).flatMap((v) => {
    const id = number(v?.id);
    if (!/^\d+$/.test(id)) return [];
    const price = Number(v.price);
    const priced = Number.isFinite(price) && price > 0;
    return [{ id, option: word(v.title), sku: word(v.sku).slice(0, 60), price: priced ? price : 0, available: v.available === true && priced }];
  });
  if (variants.length === 0) return [];
  const kindOf = category(word(p.product_type), title, isStone);
  const piece = (over: Pick<ShopifyPiece, "variantId" | "sku" | "name" | "price" | "available" | "choiceNames" | "choicePrices">): ShopifyPiece => ({
    productId,
    handle,
    category: kindOf,
    images,
    text: prose.slice(0, TEXT_LENGTH) || null,
    details,
    listedAt,
    doubts: over.price > 0 ? doubts : [...doubts, "It has no price"],
    ...over,
    name: over.name.slice(0, 200),
  });

  // A ring in four metals is one piece with a choice. Two loose stones under one name are two pieces.
  if (kindOf !== "LOOSE_STONE" && variants.length > 1) {
    const priced = variants.filter((v) => v.price > 0);
    const offered = priced.some((v) => v.available) ? priced.filter((v) => v.available) : priced;
    return [
      piece({
        variantId: productId,
        sku: variants[0].sku || `SH-${productId}`,
        name,
        price: offered.length > 0 ? Math.min(...offered.map((v) => v.price)) : 0,
        available: offered.some((v) => v.available),
        choiceNames: offered.map((v) => choiceName(v.option)),
        choicePrices: offered.map((v) => v.price),
      }),
    ];
  }
  return variants.map((v) =>
    piece({ variantId: v.id, sku: v.sku || `SH-${v.id}`, name: v.option && v.option !== "Default Title" ? `${name}, ${v.option}` : name, price: v.price, available: v.available, choiceNames: [], choicePrices: [] }),
  );
}

export const choiceName = (title: string) => word(title).slice(0, 80) || "Standard";

/**
 * The same product under another number than last time: its owner added a
 * second metal, or took one away. It is still the piece we have, not a new one.
 */
export function sameProduct(known: { variantId: string; productId: string }[], pieces: ShopifyPiece[]): { from: string; to: string }[] {
  const count = <T,>(rows: T[], key: (row: T) => string) => rows.reduce((m, row) => m.set(key(row), (m.get(key(row)) ?? 0) + 1), new Map<string, number>());
  const [had, has] = [count(known, (k) => k.productId), count(pieces, (p) => p.productId)];
  const now = new Map(pieces.map((p) => [p.productId, p.variantId]));
  return known.flatMap((k) => {
    const to = now.get(k.productId);
    return to && to !== k.variantId && had.get(k.productId) === 1 && has.get(k.productId) === 1 ? [{ from: k.variantId, to }] : [];
  });
}

// ---------------------------------------------------------------------------
// What has to change
// ---------------------------------------------------------------------------

/** A stock item as far as Shopify has a say in it. */
export type StockSide = StoneDetails & {
  id: string;
  sku: string;
  status: string;
  visibility: ItemVisibility;
  name: string;
  images: string[];
  /** A photo made here, that stays before Shopify's as long as it is one of `images`. */
  ownCover?: string | null;
  onlineDescription: string | null;
  choiceNames: string[];
  choicePrices: number[];
  /** Another Shopify product stands behind it already, maybe in another collection: it is not joined to a second one. */
  linked?: boolean;
  /** Its price in the store's currency; null when it is priced in another one. */
  price: number | null;
};
/** A piece that was brought in before. `item` null = deleted here on purpose. */
export type KnownStone = { variantId: string; item: StockSide | null; seen: Partial<StoneDetails>; doubts: string[]; offAt: Date | null; offFrom: ItemVisibility | null; missedAt: Date | null };

export type ItemChange = Partial<StoneDetails & { name: string; images: string[]; onlineDescription: string | null; price: number; choiceNames: string[]; choicePrices: number[] }>;
export type Plan = {
  /** New here, with a stock code nobody has yet. */
  add: ShopifyPiece[];
  /** In stock here already under the same code. */
  join: { piece: ShopifyPiece; item: StockSide; change: ItemChange }[];
  change: { itemId: string; change: ItemChange }[];
  /** Shopify gave other stone details, or other doubts, than the last time. */
  seen: { variantId: string; details: StoneDetails; doubts: string[] }[];
  off: { variantId: string; itemId: string; why: "SOLD" | "GONE"; from: ItemVisibility }[];
  on: { variantId: string; itemId: string; to: ItemVisibility }[];
  /** Missing for the first time: it may only have moved in the list while we read it. */
  missed: string[];
  found: string[];
  /** Too many would go at once: do nothing until the owner says it is right. */
  held: number | null;
};

const same = (a: unknown, b: unknown) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => x === b[i]) : (a ?? null) === (b ?? null));

/** Name, photos, words and price follow Shopify; a first photo made here stays first. A stone detail does when Shopify changed it, or nothing is written here. */
export function changesFor(piece: ShopifyPiece, item: StockSide, seen: Partial<StoneDetails>): ItemChange {
  const change: Record<string, unknown> = {};
  if (!same(item.name, piece.name)) change.name = piece.name;
  const images = item.ownCover && item.images.includes(item.ownCover) ? [item.ownCover, ...piece.images] : piece.images;
  if (piece.images.length > 0 && !same(item.images, images)) change.images = images;
  if (piece.text && !same(item.onlineDescription, piece.text)) change.onlineDescription = piece.text;
  if (piece.price > 0 && !same(item.price, piece.price)) change.price = piece.price;
  if (!same(item.choiceNames, piece.choiceNames) || !same(item.choicePrices, piece.choicePrices)) Object.assign(change, { choiceNames: piece.choiceNames, choicePrices: piece.choicePrices });
  for (const key of DETAIL_KEYS) {
    const now = piece.details[key];
    if (now !== null && !same(item[key], now) && (item[key] === null || !same(seen[key], now))) change[key] = now;
  }
  return change as ItemChange;
}

/** Fewer than this many going at once is an ordinary day. */
const ORDINARY = 10;

export function planShelf(pieces: ShopifyPiece[], known: KnownStone[], stock: Map<string, StockSide>, now: Date, sure = false): Plan {
  const plan: Plan = { add: [], join: [], change: [], seen: [], off: [], on: [], missed: [], found: [], held: null };
  const byVariant = new Map(known.map((k) => [k.variantId, k]));
  const taken = new Set(stock.keys());
  const joined = new Set(known.flatMap((k) => (k.item ? [k.item.id] : [])));
  const here = new Set<string>();

  for (const piece of pieces) {
    if (here.has(piece.variantId)) continue; // the list moved while it was read
    here.add(piece.variantId);
    const k = byVariant.get(piece.variantId);
    if (!k) {
      if (!piece.available) continue; // sold before it was ever here
      const own = stock.get(piece.sku);
      if (own && !own.linked && !joined.has(own.id)) {
        joined.add(own.id);
        // Sold or given away here: Shopify is behind, and it must not come back.
        plan.join.push({ piece, item: own, change: own.status === "SOLD" ? {} : changesFor(piece, own, piece.details) });
        continue;
      }
      // Two products with one code: the second gets its own.
      const sku = taken.has(piece.sku) ? `${piece.sku}-${piece.variantId.slice(-5)}` : piece.sku;
      if (taken.has(sku)) continue;
      taken.add(sku);
      plan.add.push({ ...piece, sku });
      continue;
    }
    if (k.missedAt) plan.found.push(k.variantId);
    if (!k.item) continue;
    // Sold here: what it says is history now. Whether Shopify still offers it is kept, so that the owner can be told.
    const change = k.item.status === "SOLD" ? {} : changesFor(piece, k.item, k.seen);
    if (Object.keys(change).length > 0) plan.change.push({ itemId: k.item.id, change });
    if (piece.available && k.offAt) plan.on.push({ variantId: k.variantId, itemId: k.item.id, to: k.offFrom ?? k.item.visibility });
    if (!piece.available && (k.item.visibility !== "SHOP" || !k.offAt)) plan.off.push({ variantId: k.variantId, itemId: k.item.id, why: "SOLD", from: k.item.visibility });
    if (DETAIL_KEYS.some((key) => !same(k.seen[key], piece.details[key])) || !same(k.doubts, piece.doubts)) plan.seen.push({ variantId: k.variantId, details: piece.details, doubts: piece.doubts });
  }

  for (const k of known) {
    if (here.has(k.variantId) || !k.item || (k.offAt && k.item.visibility === "SHOP")) continue;
    if (!k.missedAt) plan.missed.push(k.variantId);
    else if (now.getTime() - k.missedAt.getTime() > 60_000) plan.off.push({ variantId: k.variantId, itemId: k.item.id, why: "GONE", from: k.item.visibility });
  }

  const sold = new Set(known.filter((k) => k.item?.status === "SOLD").map((k) => k.variantId));
  const shown = known.filter((k) => k.item && k.item.status !== "SOLD" && k.item.visibility !== "SHOP").length;
  const leaving = plan.off.filter((o) => o.from !== "SHOP" && !sold.has(o.variantId)).length;
  if (!sure && leaving > ORDINARY && leaving * 2 > shown) plan.held = leaving;
  return plan;
}

/** Shopify's own server makes the small copy, so a page of cards doesn't load a page of posters. Any other address is left alone. */
export function photoAt(src: string, width: number): string {
  if (!src.startsWith("https://cdn.shopify.com/")) return src;
  const url = new URL(src);
  url.searchParams.set("width", String(width));
  return url.toString();
}
