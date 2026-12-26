import "server-only";
import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect, type ActiveSession } from "./auth";
import { db } from "./db";
import { branchScope, canManageInventory, canPublishItems } from "./rbac";
import { FREE_SHOP_PIECES, onlyFreeShop } from "./tools";

/** Runs the shop: puts pieces in it, marks them sold, changes its number. Staff of any other role may not. */
export const canRunShop = (session: ActiveSession) => canPublishItems(session.roles) && canManageInventory(session.roles);

/** This person runs one of the business's shops and sees nothing else of it (src/lib/shopInvites.ts). */
export const isShopkeeper = (session: ActiveSession) => session.shopBrandId !== null;
const mayKeepShop = (session: ActiveSession) => canRunShop(session) || isShopkeeper(session);

/**
 * For every My shop page. A business with the whole system does the same on
 * Inventory → Marketplace, so it is taken there; whoever runs one of its shops
 * does it here. Null: this person's role may not run the shop.
 */
export async function shopSession(): Promise<ActiveSession | null> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  if (!session.tools.includes("shop") && !isShopkeeper(session)) redirect("/inventory/marketplace");
  return mayKeepShop(session) ? session : null;
}

/** For every My shop action. */
export async function requireShopSession(): Promise<ActiveSession> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  if (!isShopkeeper(session) && (!session.tools.includes("shop") || !canRunShop(session))) throw new Error("Forbidden");
  return session;
}

/** Buyers' orders and offers, for a free shop and for a business with the whole system alike. Null: this person's role may not answer them. */
export async function ordersSession(): Promise<ActiveSession | null> {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  return mayKeepShop(session) ? session : null;
}

/** Which pieces this person has to do with: those of their one shop, or of their branch. */
export const ownPieces = (session: ActiveSession): Prisma.InventoryItemWhereInput => (session.shopBrandId ? { brandId: session.shopBrandId } : branchScope(session));
/** For orders: only those of a shopkeeper's own shop. `undefined` asks for all. */
export const ownOrders = (session: ActiveSession) => session.shopBrandId ?? undefined;

/** How many pieces it may have at a time; null = as many as it likes. */
export const pieceLimit = (session: ActiveSession) => (!isShopkeeper(session) && onlyFreeShop(session.tools) ? FREE_SHOP_PIECES : null);
/** A free shop has one stock, whichever branch a piece is at. */
export const countPieces = (session: ActiveSession) => db.inventoryItem.count({ where: { ...(isShopkeeper(session) ? ownPieces(session) : {}), status: { not: "SOLD" } } });

/** One of this shop's pieces that can be changed here: for sale, or sold without an invoice. Anything out with a cutter, a lab or a buyer is changed where that is written down. */
export const findPiece = (session: ActiveSession, id: string) =>
  db.inventoryItem.findFirst({ where: { id, ...ownPieces(session), status: { in: ["IN_STOCK", "SOLD"] }, saleItems: { none: {} } } });
