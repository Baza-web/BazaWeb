import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliseSaleCost, saleCostSplit, totalCost } from "../saleCost";

const line = (quantity: number, costPrice: number, consignedCostEach: number | null = null) => ({ quantity, consignedCostEach, inventoryItem: { costPrice } });

test("our own stock is all own cost", () => {
  assert.deepEqual(saleCostSplit([line(2, 1000), line(1, 250.5)]), { own: 2250.5, consigned: 0 });
});

test("a supplier's stone is owed at the price fixed on the sale line, not the item's cost today", () => {
  assert.deepEqual(saleCostSplit([line(1, 99999, 77000)]), { own: 0, consigned: 77000 });
});

test("a mixed sale keeps the two apart and the total adds up", () => {
  const cost = saleCostSplit([line(1, 1000), line(3, 0, 500.25)]);
  assert.deepEqual(cost, { own: 1000, consigned: 1500.75 });
  assert.equal(totalCost(cost), 2500.75);
});

test("an agreed price of 0 is still the supplier's stone, not our stock", () => {
  assert.deepEqual(saleCostSplit([line(1, 400, 0)]), { own: 0, consigned: 0 });
});

test("cents don't drift over many lines", () => {
  assert.equal(saleCostSplit(Array.from({ length: 10 }, () => line(1, 0.1))).own, 1);
});

test("the old plain number means own stock", () => {
  assert.deepEqual(normaliseSaleCost(12.345), { own: 12.35, consigned: 0 });
});
