import "server-only";
import { db } from "./db";
import { asCurrency, type Price } from "./currency";
import { round2 } from "./utils";

/**
 * Expected cash in the drawer: the declared opening float plus every
 * SalePayment with method CASH recorded at this branch since the shift
 * opened — never the ledger's own Cash account (code 1000), which lumps
 * every payment method together and can't answer "how much actual cash
 * should be in this drawer right now."
 */
export async function computeExpectedCash(
  drawer: { branchId: string; openedAt: Date; openingFloat: number },
  asOf: Date = new Date(),
) {
  const result = await db.salePayment.aggregate({
    _sum: { amount: true },
    where: {
      method: "CASH",
      // Dollars or baht in the drawer are counted on their own (foreignCash below), not as this currency.
      currency: null,
      paidAt: { gte: drawer.openedAt, lte: asOf },
      sale: { branchId: drawer.branchId },
    },
  });
  return round2(drawer.openingFloat + (result._sum.amount ?? 0));
}

/** Cash taken in other currencies during the shift, per currency — it sits in the same drawer but must be counted separately. */
export async function foreignCash(drawer: { branchId: string; openedAt: Date }, asOf: Date = new Date()): Promise<Price[]> {
  const rows = await db.salePayment.groupBy({
    by: ["currency"],
    _sum: { amountInCurrency: true },
    where: { method: "CASH", currency: { not: null }, paidAt: { gte: drawer.openedAt, lte: asOf }, sale: { branchId: drawer.branchId } },
  });
  return rows.map((r) => ({ currency: asCurrency(r.currency), amount: round2(r._sum.amountInCurrency ?? 0) }));
}
