import "server-only";
import { db } from "./db";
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
      paidAt: { gte: drawer.openedAt, lte: asOf },
      sale: { branchId: drawer.branchId },
    },
  });
  return round2(drawer.openingFloat + (result._sum.amount ?? 0));
}
