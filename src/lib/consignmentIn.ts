import "server-only";
import { db, type DbClient } from "./db";
import { round2 } from "./utils";

/**
 * Read side of consignment IN — stones in our shop that belong to a supplier.
 *
 * Own-stock value everywhere (dashboard, reports, statements) is the cost of
 * items that have NO ConsignmentIn row: use OWN_STOCK in the Prisma `where`.
 * What we owe a supplier is derived from the sale lines that carry
 * consignedCostEach — never stored twice.
 */
export const OWN_STOCK = { consignmentIn: null } as const;

/** Agreed price of the consigned pieces we have sold, for one item. */
export async function consignmentOwedForItem(client: DbClient, itemId: string) {
  const lines = await client.saleItem.findMany({
    where: { inventoryItemId: itemId, consignedCostEach: { not: null } },
    select: { quantity: true, consignedCostEach: true },
  });
  return round2(lines.reduce((s, l) => s + (l.consignedCostEach ?? 0) * l.quantity, 0));
}

/** Total still owed to suppliers for consigned stones we sold (agreed prices of sold pieces, less what was paid). */
export async function consignmentPayable(scope: { branchId?: string } = {}) {
  const [lines, paid] = await Promise.all([
    db.saleItem.findMany({
      where: { consignedCostEach: { not: null }, inventoryItem: scope },
      select: { quantity: true, consignedCostEach: true },
    }),
    db.consignmentIn.aggregate({ where: { item: scope }, _sum: { paidAmount: true } }),
  ]);
  const owed = lines.reduce((s, l) => s + (l.consignedCostEach ?? 0) * l.quantity, 0);
  return round2(owed - (paid._sum.paidAmount ?? 0));
}
