import { test } from "node:test";
import assert from "node:assert/strict";
import { matchScan, totalsByCurrency } from "../boothMath";
import { ownPriceIn } from "../saleMoney";

const stones = [
  { id: "a", sku: "BS-1", codes: ["Ab12Cd34"] },
  { id: "b", sku: "RUBY0001", codes: ["Zz99Yy88", "oldcode1"] },
  { id: "c", sku: "BS-10", codes: [] },
];
const id = (raw: string) => matchScan(raw, stones)?.id ?? null;

test("matchScan reads label addresses, bare codes and stock numbers", () => {
  assert.equal(id("https://verify.example.com/q/Ab12Cd34"), "a");
  assert.equal(id("https://verify.example.com/q/Ab12Cd34?x=1"), "a");
  assert.equal(id("oldcode1"), "b");
  assert.equal(id(" bs-1 "), "a");
  assert.equal(id("BS-10"), "c");
});

test("matchScan: a stock number that looks like a label code is still a stock number", () => {
  assert.equal(id("RUBY0001"), "b");
});

test("matchScan: anything else is nothing, never a near miss", () => {
  for (const raw of ["", "   ", "BS", "BS-100", "https://example.com/q/Unknown1", "https://example.com/"]) assert.equal(id(raw), null);
});

const own = { currency: null, totalInCurrency: null, paidInCurrency: null };

test("totalsByCurrency keeps what customers were charged per currency", () => {
  const totals = totalsByCurrency(
    [
      { total: 100, amountPaid: 100, currency: "THB", totalInCurrency: 3300, paidInCurrency: 3300 },
      { total: 50.5, amountPaid: 20, currency: "THB", totalInCurrency: 1650.5, paidInCurrency: 650 },
      { total: 80, amountPaid: 80, ...own },
    ],
    "USD",
  );
  assert.deepEqual(totals, [
    { currency: "THB", sales: 2, charged: 4950.5, paid: 3950 },
    { currency: "USD", sales: 1, charged: 80, paid: 80 },
  ]);
  assert.deepEqual(totalsByCurrency([], "USD"), []);
});

test("ownPriceIn is exact in the stone's own currency and converted otherwise", () => {
  const stone = { price: { amount: 1000, currency: "USD" as const }, sellingPrice: 300_000 };
  assert.equal(ownPriceIn(stone, "USD", 299, "LKR"), 1000);
  assert.equal(ownPriceIn(stone, "LKR", 1, "LKR"), 300_000);
  assert.equal(ownPriceIn(stone, "THB", 10, "LKR"), 30_000);
  assert.equal(ownPriceIn(stone, "THB", NaN, "LKR"), 0);
});
