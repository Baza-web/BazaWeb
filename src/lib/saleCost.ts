/**
 * Cost of a sale, split by whose stone was sold — pure, unit-tested
 * (src/lib/__tests__/saleCost.test.ts), shared by every place that posts or
 * re-posts a sale's journal entry.
 *
 *  - own:       cost of our own stock → Dr Cost of Goods Sold, Cr Inventory.
 *  - consigned: agreed price of stones we held for a supplier
 *               → Dr Cost of Goods Sold, Cr Accounts Payable. They were never
 *               in our Inventory account, so nothing is credited there.
 *
 * A line is "consigned" when it carries consignedCostEach — fixed on the sale
 * line at the moment of sale, so later edits, payments and voids of the sale
 * keep treating it the same way.
 */
export type SaleCost = { own: number; consigned: number };

export type SaleCostLine = {
  quantity: number;
  consignedCostEach: number | null;
  inventoryItem: { costPrice: number };
};

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function saleCostSplit(lines: SaleCostLine[]): SaleCost {
  let own = 0;
  let consigned = 0;
  for (const line of lines) {
    if (line.consignedCostEach !== null && line.consignedCostEach !== undefined) {
      consigned += round2(line.consignedCostEach * line.quantity);
    } else {
      own += round2(line.inventoryItem.costPrice * line.quantity);
    }
  }
  return { own: round2(own), consigned: round2(consigned) };
}

/** Accepts the old plain number (all own stock) or a split. */
export function normaliseSaleCost(cost: number | SaleCost): SaleCost {
  return typeof cost === "number" ? { own: round2(cost), consigned: 0 } : { own: round2(cost.own), consigned: round2(cost.consigned) };
}

export function totalCost(cost: SaleCost) {
  return round2(cost.own + cost.consigned);
}
