import type { Prisma } from "@prisma/client";

/** Orders that a piece is promised to and hasn't left the stock list for. */
export const PROMISED = { status: { in: ["ACCEPTED", "SENT", "RECEIVED"] }, stockTakenAt: null } as const satisfies Prisma.MarketOrderWhereInput;

/**
 * After anything changed about a piece's marketplace orders: when every one
 * there is has been promised, it is kept (RESERVED) and leaves the
 * marketplace; when one is free again, it comes back. Call it only after an
 * order for the piece has changed, so a piece the shop set aside by hand is
 * left alone.
 */
export async function settlePiece(tx: Prisma.TransactionClient, itemId: string) {
  const item = await tx.inventoryItem.findUnique({ where: { id: itemId }, select: { quantity: true } });
  if (!item || item.quantity <= 0) return;
  const kept = (await tx.marketOrder.count({ where: { itemId, ...PROMISED } })) >= item.quantity;
  await tx.inventoryItem.updateMany({ where: { id: itemId, status: kept ? "IN_STOCK" : "RESERVED" }, data: { status: kept ? "RESERVED" : "IN_STOCK" } });
}
