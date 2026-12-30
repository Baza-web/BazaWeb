import assert from "node:assert/strict";
import { test } from "node:test";
import { moneyState, paidState, payMethod, pieceFinder, readOrder, saleFrom, saleNotes, whatChanged, type RawOrder, type StockPiece } from "../shopifyOrderRules";

const bag = (n: number) => ({ shopMoney: { amount: n.toFixed(2), currencyCode: "LKR" } });
type RawLine = RawOrder["lineItems"]["nodes"][number];
const line = (over: Partial<RawLine> = {}): RawLine => ({
  title: "Blue Sapphire 1.2ct",
  variantTitle: "Default Title",
  sku: "GB1",
  currentQuantity: 1,
  originalUnitPriceSet: bag(50000),
  discountedUnitPriceAfterAllDiscountsSet: bag(50000),
  customAttributes: [],
  product: { id: "gid://shopify/Product/11" },
  variant: { id: "gid://shopify/ProductVariant/111" },
  ...over,
});
const raw = (over: Partial<RawOrder> = {}): RawOrder => ({
  id: "gid://shopify/Order/1",
  name: "#1001",
  createdAt: "2026-12-29T05:00:00Z",
  updatedAt: "2026-12-29T05:01:00Z",
  cancelledAt: null,
  test: false,
  tags: [],
  taxesIncluded: false,
  paymentGatewayNames: ["Credit / Debit Card Payments (onepay)"],
  note: null,
  customAttributes: [],
  currentTotalPriceSet: bag(50500),
  currentSubtotalPriceSet: bag(50000),
  currentShippingPriceSet: bag(500),
  currentTotalTaxSet: bag(0),
  totalReceivedSet: bag(50500),
  totalRefundedSet: bag(0),
  lineItems: { nodes: [line()] },
  ...over,
});
const piece = (over: Partial<StockPiece> = {}): StockPiece => ({ id: "i1", sku: "GB1", branchId: "b1", brandId: "gem", status: "IN_STOCK", quantity: 1, ...over });
const start = (o: RawOrder, find: ReturnType<typeof pieceFinder>) => {
  const order = readOrder(o)!;
  return saleFrom({ lines: order.lines, pieces: order.pieces, currency: "LKR" }, find);
};

test("an order is read: pieces, delivery and what the buyer asked for", () => {
  const o = readOrder(
    raw({
      customAttributes: [{ key: "Bought through", value: "GemLog Marketplace" }],
      shippingAddress: { name: " Amina  Perera ", phone: "+94 77 000 0000" },
      lineItems: { nodes: [line({ variantTitle: "Rose Gold", customAttributes: [{ key: "Personalisation", value: "Amina" }, { key: "_from", value: "x" }] })] },
    }),
  )!;
  assert.equal(o.delivery, 500);
  assert.equal(o.pieces, 50000);
  assert.equal(o.buyerName, "Amina Perera");
  assert.equal(o.fromMarket, true);
  assert.equal(o.lines[0].productId, "11");
  assert.equal(o.lines[0].choice, "Rose Gold");
  assert.deepEqual(o.lines[0].wishes, ["Personalisation: Amina"]);
  assert.equal(saleNotes({ ...o, delivery: "LKR 500.00" }), "Shopify order #1001, bought on the marketplace, delivery LKR 500.00, not in this total\nBlue Sapphire 1.2ct, Rose Gold (Personalisation: Amina)");
});

test("test orders and payments for other sellers' pieces are nobody's sale here", () => {
  assert.equal(readOrder(raw({ test: true })), null);
  assert.equal(readOrder(raw({ tags: ["GemLog Marketplace", "gemlog-1042"] })), null);
  assert.notEqual(readOrder(raw({ tags: ["gemlog fan"] })), null);
});

test("an order that came back in full counts as cancelled", () => {
  const o = readOrder(raw({ lineItems: { nodes: [line({ currentQuantity: 0 })] } }))!;
  assert.equal(o.cancelledAt?.toISOString(), "2026-12-29T05:01:00.000Z");
});

test("tax is added only when it is not in the prices already", () => {
  assert.equal(readOrder(raw({ currentTotalTaxSet: bag(900), taxesIncluded: true }))!.tax, 0);
  assert.equal(readOrder(raw({ currentTotalTaxSet: bag(900) }))!.tax, 900);
});

test("paid, partly paid, not paid", () => {
  const o = readOrder(raw())!;
  assert.equal(paidState(o), "PAID");
  assert.equal(paidState({ ...o, received: 10000 }), "PARTIAL");
  assert.equal(paidState({ ...o, received: 0 }), "UNPAID");
});

test("the way to pay is the nearest of ours", () => {
  assert.equal(payMethod(["Credit / Debit Card Payments (onepay)"]), "CARD");
  assert.equal(payMethod(["Koko: Buy Now Pay Later"]), "OTHER");
  assert.equal(payMethod(["Cash on Delivery (COD)"]), "CASH");
  assert.equal(payMethod(["Bank Deposit"]), "BANK_TRANSFER");
  assert.equal(payMethod([]), "OTHER");
});

test("a piece is found by Shopify's own number first, then by its stock code", () => {
  const one = piece({ id: "by-variant" });
  const jewel = piece({ id: "by-product", sku: "J1" });
  const find = pieceFinder([{ productId: "11", variantId: "gid://shopify/ProductVariant/111", item: one }, { productId: "12", variantId: "12", item: jewel }], [piece({ id: "by-sku", sku: "gb9" })]);
  const l = readOrder(raw())!.lines[0];
  assert.equal(find(l)?.id, "by-variant");
  assert.equal(find({ ...l, variantId: "555", productId: "12" })?.id, "by-product");
  assert.equal(find({ ...l, variantId: null, productId: null, sku: "GB9" })?.id, "by-sku");
  // Another stone of the same product is not this one.
  assert.equal(find({ ...l, variantId: "112", sku: "" }), null);
});

test("the invoice has the full prices and the discount, and comes to what Shopify took", () => {
  const find = pieceFinder([{ productId: "11", variantId: "111", item: piece() }], []);
  const s = start(raw({ currentSubtotalPriceSet: bag(45000), lineItems: { nodes: [line({ discountedUnitPriceAfterAllDiscountsSet: bag(45000) })] } }), find);
  assert.deepEqual(s.lines, [{ inventoryItemId: "i1", quantity: 1, priceEach: 50000 }]);
  assert.equal(s.discount, 5000);
  assert.equal(s.branchId, "b1");
  assert.equal(s.brandId, "gem");
  assert.deepEqual(s.troubles, []);
});

test("two metals of one piece are one line, to the cent", () => {
  const find = pieceFinder([{ productId: "11", variantId: "11", item: piece({ quantity: 4 }) }], []);
  const gold = line({ variant: { id: "gid://shopify/ProductVariant/1" }, currentQuantity: 2, originalUnitPriceSet: bag(100), discountedUnitPriceAfterAllDiscountsSet: bag(100) });
  const rose = line({ variant: { id: "gid://shopify/ProductVariant/2" }, originalUnitPriceSet: bag(100.1), discountedUnitPriceAfterAllDiscountsSet: bag(100.1) });
  const s = start(raw({ currentSubtotalPriceSet: bag(300.1), lineItems: { nodes: [gold, rose] } }), find);
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].quantity, 3);
  assert.equal(s.lines[0].priceEach, 100.04);
  assert.equal(Math.round((s.lines[0].priceEach * 3 - s.discount) * 100) / 100, 300.1);
});

test("a piece that can't be sold is named with the reason, and the rest is filled in", () => {
  const find = pieceFinder([], [piece({ status: "SOLD", quantity: 0 }), piece({ id: "i2", sku: "GB2" }), piece({ id: "i3", sku: "GB3", status: "RESERVED" })]);
  const lines = [line(), line({ sku: "GB2" }), line({ sku: "GB3" }), line({ sku: "GB4" }), line({ sku: "GB2", currentQuantity: 1 })];
  const s = start(raw({ lineItems: { nodes: lines.slice(0, 4) } }), find);
  assert.deepEqual(s.lines.map((l) => l.inventoryItemId), ["i2"]);
  assert.deepEqual(s.troubles.map((t) => t.why), ["GB1 is sold already, perhaps typed in by hand", "GB3 isn't in the shop now: it is kept for somebody or out", "not in your stock list"]);
  // Asked for twice, there once: neither goes on in silence.
  const twice = start(raw({ lineItems: { nodes: [lines[1], lines[4]] } }), find);
  assert.deepEqual(twice.lines, []);
  assert.equal(twice.troubles[0].why, "only 1 of GB2 in stock");
});

test("what happened to the money after the invoice", () => {
  const o = readOrder(raw())!;
  const was = moneyState(o);
  assert.equal(moneyState(readOrder(raw())!), was);
  assert.match(whatChanged({ ...o, refunded: 50500, cancelledAt: new Date() }, was), /went back to the buyer/);
  assert.match(whatChanged({ ...o, cancelledAt: new Date() }, was), /was cancelled/);
  const unpaid = moneyState({ ...o, received: 0 });
  assert.match(whatChanged(o, unpaid), /has received money/);
});
