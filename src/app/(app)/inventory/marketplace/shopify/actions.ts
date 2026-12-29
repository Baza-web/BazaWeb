"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldFormResult } from "@/components/FieldForm";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { connectCollection, shelfNote as note } from "@/lib/shopifyConnect";
import { removeShelf, runShelf, type RunResult } from "@/lib/shopifyShelf";

const PAGE = "/inventory/marketplace/shopify";

async function shelfSession(): Promise<ActiveSession> {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) throw new Error("Forbidden");
  return session;
}

function told(result: RunResult): string {
  if (!result.ok) return `error=${encodeURIComponent(result.problem)}`;
  const parts = [result.added && `${result.added} added`, result.changed && `${result.changed} changed`, result.off && `${result.off} taken off`, result.on && `${result.on} back on`].filter(Boolean);
  return `message=${encodeURIComponent(parts.length > 0 ? `Up to date: ${parts.join(", ")}.` : "Up to date. Nothing had changed in Shopify.")}`;
}

export async function connectShelf(store: string, collection: string, branchId: string, formData: FormData): Promise<FieldFormResult> {
  const session = await shelfSession();
  const done = await connectCollection(session, { store, collection, branchId, brandId: String(formData.get("brandId") ?? "") || null, move: formData.get("move") === "on" });
  if ("error" in done) return done;
  revalidatePath("/inventory", "layout");
  redirect(`${at(done.shelfId)}&${told(done.result)}`);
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
