"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldFormResult } from "@/components/FieldForm";
import { logActivity } from "@/lib/activityLog";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { openBrandShop } from "@/lib/brandShopAdmin";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { proofTag, storeAddress } from "@/lib/shopifyStones";
import { ShelfProblem, readCollection, removeShelf, runShelf, type RunResult } from "@/lib/shopifyShelf";

const PAGE = "/inventory/marketplace/shopify";

async function shelfSession(): Promise<ActiveSession> {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) throw new Error("Forbidden");
  return session;
}

const note = (session: ActiveSession, summary: string) => logActivity(session, { action: "SHOPIFY_SHELF", entityType: "INVENTORY", entityLabel: "Shopify", summary });

function told(result: RunResult): string {
  if (!result.ok) return `error=${encodeURIComponent(result.problem)}`;
  const parts = [result.added && `${result.added} added`, result.changed && `${result.changed} changed`, result.off && `${result.off} taken off`, result.on && `${result.on} back on`].filter(Boolean);
  return `message=${encodeURIComponent(parts.length > 0 ? `Up to date: ${parts.join(", ")}.` : "Up to date. Nothing had changed in Shopify.")}`;
}

export async function connectShelf(store: string, collection: string, branchId: string, formData: FormData): Promise<FieldFormResult> {
  const session = await shelfSession();
  const address = storeAddress(`${store}/collections/${collection}`);
  if (!address?.collection) return { error: "Start again with the address of the shop." };
  const branch = await db.branch.findFirst({ where: { id: branchId }, select: { id: true } });
  if (!branch) return { error: "Choose the branch where the pieces are." };
  const brandId = String(formData.get("brandId") ?? "") || null;
  const brand = brandId ? await db.brand.findFirst({ where: { id: brandId }, select: { id: true, name: true, marketSlug: true } }) : null;
  if (brandId && !brand) return { error: "Choose the brand again.", field: "brandId" };

  let shelfId: string;
  let title: string;
  try {
    const found = await readCollection(address.store, address.collection);
    // Anybody can type the address of somebody else's shop, so it has to be shown that it is theirs.
    if (!(await isPlatformSuperadmin(session))) {
      const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { slug: true } });
      if (!found.tags.has(proofTag(business.slug))) return { error: `We can't see the tag ${proofTag(business.slug)} yet. Add it to one product in this collection in Shopify, save, wait a minute and try again.` };
    }
    if (!found.pieces.some((p) => p.available)) return { error: "Nothing in this collection is for sale at the moment." };
    title = found.title;
    shelfId = (await db.shopifyShelf.create({ data: { businessId: session.businessId, store: address.store, collection: address.collection, collectionTitle: title, currency: found.currency, branchId, brandId } })).id;
  } catch (err) {
    if (err instanceof ShelfProblem) return { error: err.message };
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { error: "This collection is connected already. Open this page again to see it." };
    throw err;
  }
  // The first collection of a brand opens its shop. One that was closed on purpose stays closed.
  const opened = brand && !brand.marketSlug ? await openBrandShop(session.businessId, brand.id) : null;
  if (opened && "name" in opened) await note(session, `Opened a marketplace shop for ${opened.name}`);
  const result = await runShelf(shelfId, { move: formData.get("move") === "on", staffId: session.staffId });
  await note(session, `Connected the Shopify collection “${title}” (${address.store}) to the marketplace${brand ? ` for ${brand.name}` : ""}${result.ok ? `: ${result.added} pieces` : ""}`);
  revalidatePath("/inventory", "layout");
  redirect(`${at(shelfId)}&${told(result)}`);
}

const at = (shelfId: string) => `${PAGE}?shelf=${shelfId}`;

/** The id comes from the page, so it is looked up among this business's own. */
async function ownShelf(shelfId: string) {
  const session = await shelfSession();
  return { session, shelf: await db.shopifyShelf.findFirst({ where: { id: String(shelfId) } }) };
}

export async function checkNow(shelfId: string) {
  const { session, shelf } = await ownShelf(shelfId);
  if (!shelf) redirect(PAGE);
  const result = await runShelf(shelf.id, { staffId: session.staffId });
  revalidatePath("/inventory", "layout");
  redirect(`${at(shelf.id)}&${told(result)}`);
}

/** The owner has looked: so many pieces really are gone. */
export async function letThemGo(shelfId: string) {
  const { session, shelf } = await ownShelf(shelfId);
  if (!shelf) redirect(PAGE);
  if (!shelf.heldCount) redirect(at(shelf.id));
  const result = await runShelf(shelf.id, { sure: true, staffId: session.staffId });
  if (result.ok) await note(session, `Said that ${result.off} pieces may leave the marketplace because they are gone from Shopify`);
  revalidatePath("/inventory", "layout");
  redirect(`${at(shelf.id)}&${told(result)}`);
}

export async function pauseShelf(shelfId: string, active: boolean) {
  const { session, shelf } = await ownShelf(shelfId);
  if (!shelf) redirect(PAGE);
  await db.shopifyShelf.updateMany({ where: { id: shelf.id }, data: { active } });
  await note(session, active ? `The marketplace follows the Shopify collection “${shelf.collectionTitle}” again` : `Paused: the marketplace doesn't follow the Shopify collection “${shelf.collectionTitle}” for now`);
  if (active) return checkNow(shelf.id);
  revalidatePath(PAGE);
  redirect(`${at(shelf.id)}&message=${encodeURIComponent("Paused. The pieces stay as they are.")}`);
}

export async function stopShelf(shelfId: string) {
  const { session, shelf } = await ownShelf(shelfId);
  if (!shelf) redirect(PAGE);
  await removeShelf(session.businessId, shelf.id);
  await note(session, `Disconnected the Shopify collection “${shelf.collectionTitle}” from the marketplace`);
  revalidatePath("/inventory", "layout");
  redirect(`${PAGE}?message=${encodeURIComponent("Disconnected. The pieces are still in your stock, and only your shop sees them.")}`);
}
