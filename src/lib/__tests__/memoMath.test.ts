import { test } from "node:test";
import assert from "node:assert/strict";
import { checkMemoSettle, itemStatusAfterMemo, memoOutstanding, memoStatusFor } from "../memoMath";
import { normaliseSaleCost, saleCostSplit, totalCost } from "../saleCost";

test("outstanding = taken − returned − sold, never negative", () => {
  assert.equal(memoOutstanding({ quantity: 5, returnedQuantity: 2, soldQuantity: 1 }), 2);
  assert.equal(memoOutstanding({ quantity: 1, returnedQuantity: 0, soldQuantity: 1 }), 0);
  assert.equal(memoOutstanding({ quantity: 1, returnedQuantity: 1, soldQuantity: 1 }), 0);
});

test("memo status follows what is still out and whether anything sold", () => {
  assert.equal(memoStatusFor([{ quantity: 2, returnedQuantity: 0, soldQuantity: 0 }]), "OPEN");
  assert.equal(memoStatusFor([{ quantity: 2, returnedQuantity: 1, soldQuantity: 0 }]), "PARTIALLY_RETURNED");
  assert.equal(memoStatusFor([{ quantity: 2, returnedQuantity: 0, soldQuantity: 1 }]), "PARTIALLY_RETURNED");
  assert.equal(memoStatusFor([{ quantity: 2, returnedQuantity: 2, soldQuantity: 0 }]), "RETURNED");
  assert.equal(memoStatusFor([{ quantity: 2, returnedQuantity: 1, soldQuantity: 1 }]), "CLOSED");
  assert.equal(
    memoStatusFor([
      { quantity: 1, returnedQuantity: 1, soldQuantity: 0 },
      { quantity: 1, returnedQuantity: 0, soldQuantity: 0 },
    ]),
    "PARTIALLY_RETURNED",
  );
});

test("returned plus sold can't exceed what is still out", () => {
  const line = { quantity: 3, returnedQuantity: 1, soldQuantity: 0 };
  assert.equal(checkMemoSettle(line, { returnQuantity: 1, soldQuantity: 1 }), null);
  assert.match(checkMemoSettle(line, { returnQuantity: 2, soldQuantity: 1 }) ?? "", /Only 2 still out/);
  assert.match(checkMemoSettle(line, { returnQuantity: -1, soldQuantity: 0 }) ?? "", /whole numbers/);
  assert.match(checkMemoSettle(line, { returnQuantity: 0.5, soldQuantity: 0 }) ?? "", /whole numbers/);
});

test("item status after a memo change", () => {
  assert.equal(itemStatusAfterMemo(1, 0), "IN_STOCK");
  assert.equal(itemStatusAfterMemo(2, 3), "IN_STOCK");
  assert.equal(itemStatusAfterMemo(0, 1), "CONSIGNMENT");
  assert.equal(itemStatusAfterMemo(0, 0), "SOLD");
});

test("sale cost split: own stock credits inventory, consigned stock becomes payable", () => {
  const split = saleCostSplit([
    { quantity: 1, consignedCostEach: null, inventoryItem: { costPrice: 192000 } },
    { quantity: 2, consignedCostEach: 45000.5, inventoryItem: { costPrice: 99999 } },
    { quantity: 3, consignedCostEach: null, inventoryItem: { costPrice: 0.1 } },
  ]);
  assert.deepEqual(split, { own: 192000.3, consigned: 90001 });
  assert.equal(totalCost(split), 282001.3);
});

test("a consigned line with an agreed price of zero is still consigned, not own stock", () => {
  assert.deepEqual(saleCostSplit([{ quantity: 1, consignedCostEach: 0, inventoryItem: { costPrice: 500 } }]), { own: 0, consigned: 0 });
});

test("a plain number is treated as all own stock", () => {
  assert.deepEqual(normaliseSaleCost(1234.567), { own: 1234.57, consigned: 0 });
  assert.deepEqual(normaliseSaleCost({ own: 10, consigned: 5.005 }), { own: 10, consigned: 5.01 });
});
