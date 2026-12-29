import "server-only";
import { Prisma } from "@prisma/client";
import { logActivity } from "./activityLog";
import type { ActiveSession } from "./auth";
import { newBrand, openBrandShop } from "./brandShopAdmin";
import { MAIN_SHOP, OWN_SHOP, adviceFor } from "./collectionShops";
import { db } from "./db";
import { isPlatformSuperadmin } from "./platformAdmin";
import { ShelfProblem, readCollection, runShelf, type RunResult, type StoreShelf } from "./shopifyShelf";
import { proofTag, storeAddress } from "./shopifyStones";

/** Connecting a Shopify collection to one of the business's shops, from the Shopify page or for many at once. The caller has checked the role. */

export const shelfNote = (session: ActiveSession, summary: string) => logActivity(session, { action: "SHOPIFY_SHELF", entityType: "INVENTORY", entityLabel: "Shopify", summary });

/** Anybody can type the address of somebody else's shop, so it has to be shown that it is theirs. Null: it is. */
export async function notTheirs(session: ActiveSession, store: string, found: StoreShelf): Promise<string | null> {
  if (await isPlatformSuperadmin(session)) return null;
  // Shown once is enough for the other collections of the same store.
  if ((await db.shopifyShelf.count({ where: { store } })) > 0) return null;
  const { slug } = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { slug: true } });
  return found.tags.has(proofTag(slug)) ? null : `We can't see the tag ${proofTag(slug)} yet. Add it to one product in this collection in Shopify, save, wait a minute and try again.`;
}

export async function connectCollection(
  session: ActiveSession,
  { store, collection, branchId, brandId, move, justRead }: { store: string; collection: string; branchId: string; brandId: string | null; move: boolean; justRead?: StoreShelf },
): Promise<{ shelfId: string; title: string; result: RunResult } | { error: string; field?: string }> {
  const address = storeAddress(`${store}/collections/${collection}`);
  if (!address?.collection) return { error: "Start again with the address of the shop." };
  const branch = await db.branch.findFirst({ where: { id: branchId }, select: { id: true } });
  if (!branch) return { error: "Choose the branch where the pieces are." };
  const brand = brandId ? await db.brand.findFirst({ where: { id: brandId }, select: { id: true, name: true, marketSlug: true } }) : null;
  if (brandId && !brand) return { error: "Choose the brand again.", field: "brandId" };

  let shelfId: string;
  let found: StoreShelf;
  try {
    found = justRead ?? (await readCollection(address.store, address.collection));
    const problem = await notTheirs(session, address.store, found);
    if (problem) return { error: problem };
    if (!found.pieces.some((p) => p.available)) return { error: "Nothing in this collection is for sale at the moment." };
    shelfId = (await db.shopifyShelf.create({ data: { businessId: session.businessId, store: address.store, collection: address.collection, collectionTitle: found.title, currency: found.currency, branchId, brandId } })).id;
  } catch (err) {
    if (err instanceof ShelfProblem) return { error: err.message };
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { error: "This collection is connected already. Open this page again to see it." };
    throw err;
  }
  // The first collection of a brand opens its shop. One that was closed on purpose stays closed.
  const opened = brand && !brand.marketSlug ? await openBrandShop(session.businessId, brand.id) : null;
  if (opened && "name" in opened) await shelfNote(session, `Opened a marketplace shop for ${opened.name}`);
  const result = await runShelf(shelfId, { move, staffId: session.staffId, justRead: found });
  await shelfNote(session, `Connected the Shopify collection “${found.title}” (${address.store}) to the marketplace${brand ? ` for ${brand.name}` : ""}${result.ok ? `: ${result.added} pieces` : ""}`);
  return { shelfId, title: found.title, result };
}

export type Opened = { state: "open"; pieces: number; name: string } | { state: "nothing" | "problem"; text: string };

/** One collection into one of the shops. `into`: the main shop, a new brand with the collection's name, or the id of a brand (src/lib/collectionShops.ts). */
export async function openCollection(session: ActiveSession, { store, collection, branchId, into }: { store: string; collection: string; branchId: string; into: string }): Promise<Opened> {
  const address = storeAddress(`${store}/collections/${collection}`);
  if (!address?.collection) return { state: "problem", text: "Start again with the address of the shop." };
  let found: StoreShelf;
  try {
    found = await readCollection(address.store, address.collection);
  } catch (err) {
    if (err instanceof ShelfProblem) return { state: "problem", text: err.message };
    throw err;
  }
  const { never, why } = adviceFor({ handle: address.collection, title: found.title, count: null });
  if (never) return { state: "nothing", text: why! };
  const theirs = await notTheirs(session, address.store, found);
  if (theirs) return { state: "problem", text: theirs };

  const forSale = [...new Set(found.pieces.filter((p) => p.available).map((p) => p.productId))];
  if (forSale.length === 0) return { state: "nothing", text: "Nothing in it is for sale at the moment." };
  const elsewhere = await db.shopifyStone.findMany({ where: { productId: { in: forSale }, shelf: { store: address.store } }, select: { productId: true }, distinct: ["productId"] });
  if (elsewhere.length >= forSale.length) return { state: "nothing", text: "All its pieces are in your shops already." };

  let brand: { id: string; name: string } | null = null;
  if (into === OWN_SHOP) {
    const name = found.title.replace(/\s+/g, " ").trim().slice(0, 60).trim();
    brand = await db.brand.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true, name: true } });
    if (!brand) {
      const made = await newBrand(session, name);
      if ("error" in made) return { state: "problem", text: made.error };
      brand = { id: made.id, name };
    }
  } else if (into !== MAIN_SHOP) {
    brand = await db.brand.findFirst({ where: { id: into }, select: { id: true, name: true } });
    if (!brand) return { state: "problem", text: "Choose the shop again: this brand isn't there any more." };
  }
  const done = await connectCollection(session, { store: address.store, collection: address.collection, branchId, brandId: brand?.id ?? null, move: false, justRead: found });
  if ("error" in done) return { state: "problem", text: done.error };
  if (!done.result.ok) return { state: "problem", text: done.result.problem };
  return { state: "open", pieces: done.result.added, name: brand?.name ?? session.businessName };
}
