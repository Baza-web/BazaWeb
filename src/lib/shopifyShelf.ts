import "server-only";
import { Prisma, type ItemVisibility, type ShopifyShelf } from "@prisma/client";
import { unscopedDb, type DbClient } from "./db";
import { asCurrency, fromBook, isCurrencyCode, type CurrencyCode } from "./currency";
import { ratesForBusiness } from "./exchangeRates";
import { pricedIn, type RateTable } from "./rateMath";
import type { StoreCollection } from "./collectionShops";
import { PROMISED, settlePiece } from "./marketStock";
import { recordMovements } from "./stockMovements";
import { tellAcross } from "./tellOwner";
import { canOpen } from "./tools";
import { ACCESS, accessNow } from "./upgradeRules";
import { choiceName, idIn, isPublicHost, planShelf, rawProduct, readProduct, sameProduct, type ItemChange, type KnownStone, type Plan, type ShopifyPiece, type StockSide, type StoneDetails, type StoreProduct } from "./shopifyStones";

/**
 * Shopify collections on the marketplace, each in the shop of one brand or in
 * the business's own. A product is in one shop only: the collection that was
 * connected first keeps it, unless the owner moves it. The store's Storefront API says
 * what is in it, what it costs and whether it can still be bought. It answers
 * without a key; nothing is ever written to Shopify. The store's pages with
 * the same data (/products.json) refuse servers: scripts/shopify-check.mjs shows it. Run every few minutes by the
 * app itself (src/lib/timers.ts), by "Check now" and by the cron route.
 *
 * Shopify leads for the name, photos, words, price and "still for sale". What
 * a piece cost, its notes, its certificate and where it is belong to this
 * system and are never touched. The rules are in shopifyStones.ts.
 *
 * There may be no session here, so every query names the business itself.
 */

/** Something the owner can read and act on. */
export class ShelfProblem extends Error {}

/** One marketplace page reads a thousand pieces at most (src/lib/storefront.ts). */
export const MOST_PIECES = 1000;
const PER_PAGE = 250;
const MOST_BYTES = 20 * 1024 * 1024;
/** A run that stopped halfway doesn't block the next one for longer than this. */
const STUCK_AFTER = 10 * 60_000;
export const EVERY_MINUTES = 10;

const BUSY = "Shopify is busy. We try again in a few minutes.";
const API = "/api/2026-10/graphql.json";

/** For tests: a stand-in store on this machine (tests/shopify-shelf.spec.ts) answers instead of the internet. */
export const standIn = () => process.env.SHOPIFY_STANDIN_URL || null;

/** `question`: sent along, for the Storefront API. Null: there is no such page. */
async function readStore(store: string, path: string, { question, wait = 30_000 }: { question?: object; wait?: number } = {}): Promise<unknown | null> {
  const signal = AbortSignal.timeout(wait);
  let url = new URL(path, standIn() ?? `https://${store}`);
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!standIn() && (url.protocol !== "https:" || url.port || !isPublicHost(url.hostname))) throw new ShelfProblem("That address doesn't lead to a public web shop.");
      const res = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        signal,
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; stock-reader)", ...(question && { "Content-Type": "application/json" }) },
        ...(question && { method: "POST", body: JSON.stringify(question) }),
      });
      const to = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && to) {
        url = new URL(to, url);
        if (/\/password\/?$/.test(url.pathname)) throw new ShelfProblem("This Shopify store is closed with a password, so buyers can't see it either. Open it in Shopify first.");
        continue;
      }
      if (res.status === 404) return null;
      if (res.status === 429 || res.status === 430) throw new ShelfProblem(BUSY);
      if (!res.ok) throw new ShelfProblem(`The store answered with an error (${res.status}). We try again in a few minutes.`);
      return JSON.parse(await upTo(res, MOST_BYTES));
    }
    throw new ShelfProblem("That address keeps sending us somewhere else.");
  } catch (err) {
    if (err instanceof ShelfProblem) throw err;
    if (err instanceof SyntaxError) throw new ShelfProblem("That address doesn't answer like a Shopify store. Check it for a typing mistake.");
    throw new ShelfProblem("The store could not be reached. Check the address, or try again in a few minutes.");
  }
}

/** Asks the store's Storefront API, which is open without a key. */
export async function askStore<T>(store: string, query: string, variables: object = {}, wait?: number): Promise<T> {
  const answer = (await readStore(store, API, { question: { query, variables }, wait })) as { data?: T | null; errors?: { extensions?: { code?: unknown } }[] } | null;
  if (Array.isArray(answer?.errors) && answer.errors.length > 0) {
    if (answer.errors.some((e) => e?.extensions?.code === "THROTTLED")) throw new ShelfProblem(BUSY);
    console.error(`Shopify store ${store} refused a question`, JSON.stringify(answer.errors).slice(0, 500));
    throw new ShelfProblem("The store doesn't let us read its pieces. We try again in a few minutes.");
  }
  if (!answer?.data) throw new ShelfProblem("That address doesn't answer like a Shopify store. Check it for a typing mistake.");
  return answer.data;
}

async function upTo(res: Response, most: number): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  if (!res.body) return "";
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > most) throw new ShelfProblem("The store sent more than we can read.");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

export type Collection = StoreCollection;

export async function listCollections(store: string): Promise<Collection[]> {
  try {
    return await listWithCounts(store);
  } catch (err) {
    if (!(err instanceof ShelfProblem) || err.message !== BUSY) throw err;
    // The Storefront API has the same names, only not how many pieces are in each.
    const { collections } = await askStore<{ collections: { nodes: { handle: string; title: string }[] } }>(store, "{ collections(first: 250, sortKey: TITLE) { nodes { handle title } } }");
    return collections.nodes.map((c) => ({ handle: c.handle, title: c.title.trim().slice(0, 120) || c.handle, count: null }));
  }
}

async function listWithCounts(store: string): Promise<Collection[]> {
  const found: Collection[] = [];
  for (let page = 1; page <= 4; page++) {
    const body = (await readStore(store, `/collections.json?limit=${PER_PAGE}&page=${page}`)) as { collections?: { handle?: unknown; title?: unknown; products_count?: unknown }[] } | null;
    if (!Array.isArray(body?.collections)) throw new ShelfProblem("That address doesn't answer like a Shopify store. Check it for a typing mistake.");
    for (const c of body.collections) if (typeof c.handle === "string" && typeof c.title === "string") found.push({ handle: c.handle, title: c.title.trim().slice(0, 120) || c.handle, count: typeof c.products_count === "number" ? c.products_count : null });
    if (body.collections.length < PER_PAGE) break;
  }
  return found.sort((a, b) => a.title.localeCompare(b.title));
}

export type StoreShelf = { title: string; currency: CurrencyCode; pieces: ShopifyPiece[]; tags: Set<string> };

const PIECES = `query ($handle: String!, $after: String) {
  shop { paymentSettings { currencyCode } }
  collection(handle: $handle) {
    title
    products(first: ${PER_PAGE}, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id handle title descriptionHtml productType createdAt tags
        images(first: 12) { nodes { url } }
        variants(first: 100) { nodes { id title sku availableForSale price { amount currencyCode } } }
      }
    }
  }
}`;
type Pieces = { shop: { paymentSettings: { currencyCode: string } }; collection: { title: string; products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: StoreProduct[] } } | null };

/** The whole collection, or a ShelfProblem. Never half of it: a piece that is missing here would leave the marketplace. */
export async function readCollection(store: string, collection: string): Promise<StoreShelf> {
  const pieces: ShopifyPiece[] = [];
  const tags = new Set<string>();
  const currencies = new Set<string>();
  let title = "";
  let after: string | null = null;
  do {
    const found: Pieces = await askStore<Pieces>(store, PIECES, { handle: collection, after });
    if (!found.collection) throw new ShelfProblem("This collection is not on the store's public pages any more.");
    title ||= found.collection.title;
    const { nodes, pageInfo } = found.collection.products;
    for (const product of nodes) {
      pieces.push(...readProduct(rawProduct(product)));
      for (const tag of product.tags) tags.add(tag.trim().toLowerCase());
      for (const v of product.variants.nodes) currencies.add(v.price.currencyCode);
    }
    if (currencies.size === 0) currencies.add(found.shop.paymentSettings.currencyCode);
    if (pieces.length > MOST_PIECES * 3) throw new ShelfProblem(`This collection is too big. Choose one with up to ${MOST_PIECES} pieces.`);
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
  const [currency] = currencies;
  if (currencies.size !== 1 || !isCurrencyCode(currency)) throw new ShelfProblem("The store's currency is not one we know.");
  if (pieces.filter((p) => p.available).length > MOST_PIECES) throw new ShelfProblem(`This collection is too big. Choose one with up to ${MOST_PIECES} pieces for sale.`);
  return { title: title.trim().slice(0, 120) || collection, currency, pieces, tags };
}

const ITEM = {
  id: true, sku: true, status: true, visibility: true, name: true, images: true, ownCover: true, onlineDescription: true, brandId: true, choiceNames: true, choicePrices: true,
  sellingPrice: true, tradePrice: true, priceCurrency: true, sellingPriceCurrency: true, tradePriceCurrency: true,
  gemstoneType: true, caratWeight: true, cut: true, clarity: true, certification: true, color: true, origin: true, treatment: true, dimensionsMm: true, metalType: true,
} as const satisfies Prisma.InventoryItemSelect;
type Item = Prisma.InventoryItemGetPayload<{ select: typeof ITEM }>;

const side = (item: Item, book: CurrencyCode, store: CurrencyCode): StockSide => ({ ...item, price: (item.priceCurrency ?? book) === store ? (item.priceCurrency ? item.sellingPriceCurrency : item.sellingPrice) : null });
/** What is in stock under these pieces' codes, by code. */
async function stockUnder(businessId: string, pieces: ShopifyPiece[], book: CurrencyCode, store: CurrencyCode) {
  const items = await unscopedDb.inventoryItem.findMany({ where: { businessId, sku: { in: codesOf(pieces) } }, select: ITEM });
  const stones = await unscopedDb.shopifyStone.findMany({ where: { businessId, itemId: { in: items.map((i) => i.id) } }, select: { itemId: true } });
  const linked = new Set(stones.map((s) => s.itemId));
  return { items, bySku: new Map(items.map((i) => [i.sku, { ...side(i, book, store), linked: linked.has(i.id) }])) };
}
/** Also the codes a second product with the same code would get (planShelf). */
const codesOf = (pieces: ShopifyPiece[]) => pieces.flatMap((p) => [p.sku, `${p.sku}-${p.variantId.slice(-5)}`]);

/**
 * Products that another connected collection of this business shows. Not those
 * that are gone from it: the next collection that has them may take them over.
 */
async function heldElsewhere(businessId: string, pieces: ShopifyPiece[], shelfId?: string) {
  const stones = await unscopedDb.shopifyStone.findMany({
    where: { businessId, ...(shelfId ? { shelfId: { not: shelfId } } : {}), productId: { in: [...new Set(pieces.map((p) => p.productId))] } },
    select: { id: true, productId: true, itemId: true, offWhy: true, shelf: { select: { collectionTitle: true } } },
  });
  return { held: stones.filter((s) => s.offWhy !== "GONE"), free: stones.filter((s) => s.offWhy === "GONE") };
}

/** What would happen if this collection were connected now. Changes nothing. */
export async function lookFirst(businessId: string, found: StoreShelf): Promise<{ plan: Plan; soldOut: number; doubts: ShopifyPiece[]; elsewhere: { count: number; titles: string[] } }> {
  const [business, { held }] = await Promise.all([
    unscopedDb.business.findUniqueOrThrow({ where: { id: businessId }, select: { currency: true } }),
    heldElsewhere(businessId, found.pieces),
  ]);
  const theirs = new Set(held.map((h) => h.productId));
  const pieces = found.pieces.filter((p) => !theirs.has(p.productId));
  const { bySku } = await stockUnder(businessId, pieces, asCurrency(business.currency), found.currency);
  const plan = planShelf(pieces, [], bySku, new Date());
  return {
    plan,
    soldOut: pieces.filter((p) => !p.available).length,
    doubts: pieces.filter((p) => p.available && p.doubts.length > 0),
    elsewhere: { count: theirs.size, titles: [...new Set(held.map((h) => h.shelf.collectionTitle))] },
  };
}

export type RunResult = { ok: true; added: number; changed: number; off: number; on: number } | { ok: false; problem: string };

/** Brings the marketplace in line with Shopify once. `sure` = the owner said that so many may go. `move` = also take the pieces that other collections show. `justRead` = the collection, when it was read a moment ago. */
export async function runShelf(shelfId: string, { sure = false, move = false, staffId = null, justRead }: { sure?: boolean; move?: boolean; staffId?: string | null; justRead?: StoreShelf } = {}): Promise<RunResult> {
  const now = new Date();
  const claimed = await unscopedDb.shopifyShelf.updateMany({ where: { id: shelfId, active: true, OR: [{ runningSince: null }, { runningSince: { lt: new Date(now.getTime() - STUCK_AFTER) } }] }, data: { runningSince: now } });
  if (claimed.count === 0) return { ok: false, problem: "It is being checked at this moment. Look again in a minute." };
  const shelf = await unscopedDb.shopifyShelf.findUniqueOrThrow({ where: { id: shelfId } });
  // Only the run that holds the shelf may finish it.
  const finish = (data: Prisma.ShopifyShelfUpdateManyMutationInput) => unscopedDb.shopifyShelf.updateMany({ where: { id: shelfId, runningSince: now }, data: { ...data, checkedAt: now, runningSince: null } });
  try {
    const found = justRead ?? (await readCollection(shelf.store, shelf.collection));
    if (found.currency !== shelf.currency) throw new ShelfProblem(`The store now shows prices in ${found.currency}, not ${shelf.currency}. Nothing was changed. Connect it again if that is right.`);
    const { plan, counts } = await bringInLine(shelf, found, now, { sure, move, staffId });
    if (plan.held !== null) {
      await finish({ heldCount: plan.held, problem: null });
      if (shelf.heldCount === null) {
        await tellOwners(shelf, { title: "Shopify: please check", body: `${plan.held} pieces are gone from “${found.title}” at once. They stay on the marketplace until you say it is right.` });
      }
      return { ok: false, problem: `${plan.held} pieces would leave the marketplace at once. Please look at it first.` };
    }
    await finish({ updatedAt: now, problem: null, heldCount: null, collectionTitle: found.title });
    return { ok: true, ...counts };
  } catch (err) {
    const problem = err instanceof ShelfProblem ? err.message : "Something went wrong on our side. We try again in a few minutes.";
    if (!(err instanceof ShelfProblem)) console.error(`Shopify shelf ${shelfId} failed`, err);
    await finish({ problem });
    // Told once, when it has not worked for six hours: until then the next runs usually put it right.
    const since = (shelf.updatedAt ?? shelf.createdAt).getTime() + 6 * 3600_000;
    if (now.getTime() >= since && (shelf.checkedAt?.getTime() ?? 0) < since) {
      await tellOwners(shelf, { title: "Shopify: the marketplace is not up to date", body: problem });
    }
    return { ok: false, problem };
  }
}

async function tellOwners(shelf: ShopifyShelf, message: { title: string; body: string }) {
  const owners = await unscopedDb.staff.findMany({ where: { businessId: shelf.businessId, active: true, role: { in: ["OWNER", "ADMIN"] } }, select: { id: true } });
  await tellAcross(owners.map((o) => o.id), { ...message, link: `/inventory/marketplace/shopify?shelf=${shelf.id}` });
}

/** Pieces of other collections that are gone there, or that the owner wants here, become this one's, with what they cost, their notes and their history. */
async function takeOver(shelf: ShopifyShelf, found: StoreShelf, move: boolean): Promise<ShopifyPiece[]> {
  const { held, free } = await heldElsewhere(shelf.businessId, found.pieces, shelf.id);
  const mine = move ? [...held, ...free] : free;
  if (mine.length > 0) {
    const items = mine.flatMap((s) => (s.itemId ? [s.itemId] : []));
    await unscopedDb.$transaction([
      unscopedDb.shopifyStone.updateMany({ where: { id: { in: mine.map((s) => s.id) }, businessId: shelf.businessId }, data: { shelfId: shelf.id, missedAt: null } }),
      unscopedDb.inventoryItem.updateMany({ where: { id: { in: items }, businessId: shelf.businessId, status: { not: "SOLD" } }, data: { brandId: shelf.brandId } }),
    ]);
  }
  const theirs = new Set(move ? [] : held.map((h) => h.productId));
  return found.pieces.filter((p) => !theirs.has(p.productId));
}

async function bringInLine(shelf: ShopifyShelf, found: StoreShelf, now: Date, { sure, move, staffId }: { sure: boolean; move: boolean; staffId: string | null }) {
  const { businessId } = shelf;
  const pieces = await takeOver(shelf, found, move);
  const had = await unscopedDb.shopifyStone.findMany({ where: { shelfId: shelf.id }, select: { variantId: true, productId: true } });
  for (const { from, to } of sameProduct(had, pieces)) await unscopedDb.shopifyStone.updateMany({ where: { shelfId: shelf.id, variantId: from }, data: { variantId: to } });
  const store = found.currency;
  const business = await unscopedDb.business.findUniqueOrThrow({ where: { id: businessId }, select: { currency: true } });
  const book = asCurrency(business.currency);
  const rates = await ratesForBusiness(businessId, book);
  const [stones, stock] = await Promise.all([
    unscopedDb.shopifyStone.findMany({ where: { shelfId: shelf.id }, include: { item: { select: ITEM } } }),
    stockUnder(businessId, pieces, book, store),
  ]);
  const items = new Map([...stock.items, ...stones.flatMap((s) => (s.item ? [s.item] : []))].map((i) => [i.id, i]));
  const known: KnownStone[] = stones.map((s) => ({ ...s, item: s.item && side(s.item, book, store), seen: s.seen as Partial<StoneDetails> }));
  const plan = planShelf(pieces, known, stock.bySku, now, sure);
  const counts = { added: plan.add.length + plan.join.length, changed: plan.change.length, off: plan.off.filter((o) => o.from !== "SHOP").length, on: plan.on.length };
  if (plan.held !== null) return { plan, counts };

  const link = (piece: ShopifyPiece) => ({ businessId, shelfId: shelf.id, productId: piece.productId, variantId: piece.variantId, handle: piece.handle, seen: piece.details, doubts: piece.doubts });
  await unscopedDb.$transaction(
    async (tx) => {
      if (plan.add.length > 0) {
        const made = await tx.inventoryItem.createManyAndReturn({
          data: plan.add.map((piece) => ({
            businessId,
            branchId: shelf.branchId,
            brandId: shelf.brandId,
            sku: piece.sku,
            name: piece.name,
            category: piece.category,
            ...piece.details,
            ...priceData(piece.price, null, store, rates),
            quantity: atLeast(piece),
            costPrice: 0, // Shopify's public pages don't say; the owner fills it in
            images: piece.images,
            onlineDescription: piece.text,
            choiceNames: piece.choiceNames,
            choicePrices: piece.choicePrices,
            visibility: "PUBLIC" as const,
            createdAt: piece.listedAt, // so that "newest" on the marketplace means the newest in the shop
          })),
          select: { id: true, sku: true, caratWeight: true, quantity: true },
        });
        const bySku = new Map(plan.add.map((piece) => [piece.sku, piece]));
        await tx.shopifyStone.createMany({ data: made.map((item) => ({ ...link(bySku.get(item.sku)!), itemId: item.id })) });
        await recordMovements(
          tx as unknown as DbClient, // names the business in every row
          made.map((item) => ({ itemId: item.id, businessId, staffId, type: "CREATED" as const, holder: { type: "SHOP" as const, branchId: shelf.branchId }, quantity: item.quantity, caratAfter: item.caratWeight, note: "Added from Shopify" })),
        );
      }
      for (const { piece, item, change } of plan.join) {
        const was = items.get(item.id)!;
        const sold = item.status === "SOLD";
        await tx.shopifyStone.create({ data: { ...link(piece), itemId: item.id, before: sold ? undefined : was } });
        if (!sold) await tx.inventoryItem.updateMany({ where: { id: item.id, businessId }, data: { ...itemData(change, was, store, rates), visibility: "PUBLIC", brandId: shelf.brandId } });
      }
      for (const { itemId, change } of plan.change) await tx.inventoryItem.updateMany({ where: { id: itemId, businessId, status: { not: "SOLD" } }, data: itemData(change, items.get(itemId)!, store, rates) });
      for (const { variantId, details, doubts } of plan.seen) await tx.shopifyStone.updateMany({ where: { shelfId: shelf.id, variantId }, data: { seen: details, doubts } });
      for (const o of plan.off) {
        await tx.inventoryItem.updateMany({ where: { id: o.itemId, businessId }, data: { visibility: "SHOP" } });
        await tx.shopifyStone.updateMany({ where: { shelfId: shelf.id, variantId: o.variantId }, data: { offAt: now, offWhy: o.why, offFrom: o.from, missedAt: null } });
      }
      for (const o of plan.on) {
        await tx.inventoryItem.updateMany({ where: { id: o.itemId, businessId }, data: { visibility: o.to } });
        await tx.shopifyStone.updateMany({ where: { shelfId: shelf.id, variantId: o.variantId }, data: { offAt: null, offWhy: null, offFrom: null } });
      }
      await fillUp(tx, shelf, pieces, staffId);
      if (plan.missed.length > 0) await tx.shopifyStone.updateMany({ where: { shelfId: shelf.id, variantId: { in: plan.missed } }, data: { missedAt: now } });
      if (plan.found.length > 0) await tx.shopifyStone.updateMany({ where: { shelfId: shelf.id, variantId: { in: plan.found } }, data: { missedAt: null } });
    },
    { timeout: 90_000, maxWait: 10_000 },
  );
  return { plan, counts };
}

/**
 * How many there are at the least. Shopify's public pages give no numbers, but
 * they say which metals or sizes can be bought: one of each. A stone, which
 * comes in one way only, is one.
 */
const atLeast = (piece: ShopifyPiece) => Math.max(1, piece.available ? piece.choiceNames.length : 0);

/**
 * A piece that comes in several metals is sold again and again: while Shopify
 * still has it, an order here doesn't take it off the marketplace. Only for
 * pieces that came from Shopify; one that was here before keeps its own number.
 */
async function fillUp(tx: Prisma.TransactionClient, shelf: ShopifyShelf, pieces: ShopifyPiece[], staffId: string | null) {
  const most = new Map(pieces.filter((p) => atLeast(p) > 1).map((p) => [p.variantId, atLeast(p)]));
  if (most.size === 0) return;
  const stones = await tx.shopifyStone.findMany({
    where: { shelfId: shelf.id, variantId: { in: [...most.keys()] }, before: { equals: Prisma.AnyNull }, item: { status: { in: ["IN_STOCK", "RESERVED"] } } },
    select: { variantId: true, item: { select: { id: true, quantity: true, status: true, branchId: true } } },
  });
  const low = stones.flatMap((s) => (s.item && s.item.quantity < most.get(s.variantId)! ? [{ ...s.item, to: most.get(s.variantId)! }] : []));
  for (const to of new Set(low.map((i) => i.to))) {
    await tx.inventoryItem.updateMany({ where: { id: { in: low.filter((i) => i.to === to).map((i) => i.id) }, businessId: shelf.businessId, quantity: { lt: to } }, data: { quantity: to } });
  }
  if (low.length === 0) return;
  await recordMovements(
    tx as unknown as DbClient, // names the business in every row
    low.map((i) => ({ itemId: i.id, businessId: shelf.businessId, staffId, type: "ADJUSTMENT" as const, holder: { type: "SHOP" as const, branchId: i.branchId }, quantity: i.to, note: `Shopify has it in ${i.to} choices, so at least ${i.to} are in stock` })),
  );
  // Kept for a buyer as the only one: now there are more, so it goes back on. One that was set aside by hand stays aside.
  const kept = low.filter((i) => i.status === "RESERVED").map((i) => i.id);
  const promised = kept.length > 0 ? await tx.marketOrder.groupBy({ by: ["itemId"], where: { itemId: { in: kept }, ...PROMISED } }) : [];
  for (const { itemId } of promised) await settlePiece(tx, itemId!);
}

function priceData(selling: number, trade: number | null, store: CurrencyCode, rates: RateTable) {
  const priced = pricedIn(store, { selling, trade }, rates);
  if ("error" in priced) throw new ShelfProblem(priced.error);
  return priced.data;
}

/** The change as the stock list keeps it. A dealer price typed here keeps its value when the asking price moves to the store's currency. */
function itemData(change: ItemChange, was: Item, store: CurrencyCode, rates: RateTable): Prisma.InventoryItemUncheckedUpdateManyInput {
  const { price, ...rest } = change;
  if (price === undefined) return rest;
  if ((was.priceCurrency ?? rates.book) === store) return { ...rest, ...priceData(price, was.priceCurrency ? was.tradePriceCurrency : was.tradePrice, store, rates) };
  const rate = rates.rates[store]?.rate;
  const trade = was.tradePrice === null ? null : rate ? fromBook(was.tradePrice, rate, store) : was.tradePrice;
  return { ...rest, ...priceData(price, trade, store, rates) };
}

/**
 * Takes the shelf away. Pieces that came from Shopify stay in stock, seen by
 * the shop only; pieces that were here before get back what they said then.
 */
export async function removeShelf(businessId: string, shelfId: string): Promise<void> {
  const [stones, brands] = await Promise.all([
    unscopedDb.shopifyStone.findMany({ where: { businessId, shelfId, itemId: { not: null } }, select: { itemId: true, before: true } }),
    unscopedDb.brand.findMany({ where: { businessId }, select: { id: true } }),
  ]);
  const known = new Set(brands.map((b) => b.id));
  await unscopedDb.$transaction(
    async (tx) => {
      const mine = { businessId, status: { not: "SOLD" as const } };
      await tx.inventoryItem.updateMany({ where: { ...mine, id: { in: stones.map((s) => s.itemId!) } }, data: { visibility: "SHOP" } });
      for (const s of stones) {
        if (!s.before) continue;
        const { id: _id, sku: _sku, status: _status, ...was } = s.before as unknown as Item;
        await tx.inventoryItem.updateMany({ where: { ...mine, id: s.itemId! }, data: { ...was, brandId: was.brandId && known.has(was.brandId) ? was.brandId : null } });
      }
      await tx.shopifyShelf.deleteMany({ where: { id: shelfId, businessId } });
    },
    { timeout: 60_000 },
  );
}

/** Every connected collection, one after the other. A business that lost the whole system keeps its pieces, but they stop following Shopify. */
export async function runAllShelves(): Promise<{ shelves: number; failed: number }> {
  const shelves = await unscopedDb.shopifyShelf.findMany({
    where: { active: true, business: { active: true, practiceFilledAt: null } },
    select: { id: true, store: true, business: { select: ACCESS } },
    orderBy: { checkedAt: { sort: "asc", nulls: "first" } },
  });
  let failed = 0;
  const open = shelves.filter((s) => canOpen(accessNow(s.business).tools, "/inventory/marketplace"));
  // A store that is busy is left alone until the next time: its other collections come first then.
  const busy = new Set<string>();
  for (const shelf of open) {
    if (busy.has(shelf.store)) continue;
    const result = await runShelf(shelf.id);
    if (result.ok) continue;
    failed++;
    if (result.problem === BUSY) busy.add(shelf.store);
  }
  return { shelves: open.length, failed };
}

/**
 * Asked at the moment a buyer orders: is it still for sale in Shopify? Only a
 * clear "no" stops the order. If the store doesn't answer in time the order
 * goes on, because the shop says yes or no to every order anyway.
 */
export async function stillInShopify(itemId: string, choice?: string): Promise<"YES" | "NOT_THIS_CHOICE" | "SOLD"> {
  const stone = await unscopedDb.shopifyStone.findUnique({ where: { itemId }, include: { shelf: true, item: { select: { visibility: true } } } });
  if (!stone?.item || !stone.shelf.active) return "YES";
  let available: boolean;
  try {
    type Variants = { product: { variants: { nodes: { id: string; title: string; availableForSale: boolean }[] } } | null };
    const { product } = await askStore<Variants>(stone.shelf.store, "query ($handle: String!) { product(handle: $handle) { variants(first: 100) { nodes { id title availableForSale } } } }", { handle: stone.handle }, 4000);
    const all = product?.variants.nodes ?? [];
    // One piece with a choice of metals is for sale as long as one of them is.
    available = stone.variantId === stone.productId ? all.some((v) => v.availableForSale) : all.find((v) => idIn(v.id) === stone.variantId)?.availableForSale === true;
    if (available && choice && all.some((v) => !v.availableForSale && choiceName(v.title) === choice)) return "NOT_THIS_CHOICE";
  } catch {
    return "YES";
  }
  if (available) return "YES";
  const from: ItemVisibility = stone.item.visibility;
  await unscopedDb.$transaction([
    unscopedDb.inventoryItem.updateMany({ where: { id: itemId, businessId: stone.businessId }, data: { visibility: "SHOP" } }),
    unscopedDb.shopifyStone.update({ where: { id: stone.id }, data: { offAt: new Date(), offWhy: "SOLD", offFrom: from, missedAt: null } }),
  ]);
  return "SOLD";
}

/** Whether a piece follows Shopify, for a note where its name and price can be changed. */
export async function followsShopify(businessId: string, itemId: string): Promise<{ link: string } | null> {
  const stone = await unscopedDb.shopifyStone.findFirst({ where: { businessId, itemId }, select: { handle: true, shelf: { select: { store: true, active: true } } } });
  return stone?.shelf.active ? { link: `https://${stone.shelf.store}/products/${encodeURIComponent(stone.handle)}` } : null;
}

