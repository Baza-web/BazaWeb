import "server-only";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect, type ActiveSession } from "./auth";
import { db } from "./db";
import { branchScope, canManageInventory, canPublishItems } from "./rbac";
import { FREE_SHOP_PIECES, onlyFreeShop } from "./tools";

/** Runs the shop: puts pieces in it, marks them sold, changes its number. Staff of any other role may not. */
export const canRunShop = (session: ActiveSession) => canPublishItems(session.roles) && canManageInventory(session.roles);

/**
 * For every My shop page. A business with the whole system does the same on
 * Inventory → Marketplace, so it is taken there. Null: this person's role may
 * not run the shop.
 */
export async function shopSession(): Promise<ActiveSession | null> {
  const session = await requireSessionOrRedirect();
  if (!session.tools.includes("shop")) redirect("/inventory/marketplace");
  return canRunShop(session) ? session : null;
}

/** For every My shop action. */
export async function requireShopSession(): Promise<ActiveSession> {
  const session = await requireSessionOrRedirect();
  if (!session.tools.includes("shop") || !canRunShop(session)) throw new Error("Forbidden");
  return session;
}

/** Buyers' orders and offers, for a free shop and for a business with the whole system alike. Null: this person's role may not answer them. */
export async function ordersSession(): Promise<ActiveSession | null> {
  const session = await requireSessionOrRedirect();
  return canRunShop(session) ? session : null;
}

/** How many pieces it may have at a time; null = as many as it likes. */
export const pieceLimit = (session: ActiveSession) => (onlyFreeShop(session.tools) ? FREE_SHOP_PIECES : null);
export const countPieces = () => db.inventoryItem.count({ where: { status: { not: "SOLD" } } });

/** One of this shop's pieces that can be changed here: for sale, or sold without an invoice. Anything out with a cutter, a lab or a buyer is changed where that is written down. */
export const findPiece = (session: ActiveSession, id: string) =>
  db.inventoryItem.findFirst({ where: { id, ...branchScope(session), status: { in: ["IN_STOCK", "SOLD"] }, saleItems: { none: {} } } });
