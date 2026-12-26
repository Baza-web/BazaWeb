import assert from "node:assert/strict";
import { test } from "node:test";
import { rawProduct, readProduct, type StoreProduct } from "../shopifyStones";

const gem = (over: Partial<StoreProduct> = {}): StoreProduct => ({
  id: "gid://shopify/Product/77",
  handle: "blue",
  title: "Blue Sapphire 1.20ct",
  descriptionHtml: "<p>Weight: 1.20 Carats<br>Origin: Ceylon</p>",
  productType: "",
  createdAt: "2025-12-01T00:00:00Z",
  tags: ["ceylon"],
  images: { nodes: [{ url: "https://cdn.shopify.com/s/files/1/a.jpg?v=1" }] },
  variants: { nodes: [{ id: "gid://shopify/ProductVariant/99", title: "Default Title", sku: null, availableForSale: true, price: { amount: "120000.0", currencyCode: "LKR" } }] },
  ...over,
});

test("a product of the Storefront API is read like one of the store's list", () => {
  const [piece] = readProduct(rawProduct(gem()));
  assert.deepEqual([piece.productId, piece.variantId, piece.sku, piece.price, piece.available, piece.images.length], ["77", "99", "SH-99", 120000, true, 1]);
  assert.deepEqual([piece.details.caratWeight, piece.details.origin, piece.category], [1.2, "Ceylon (Sri Lanka)", "LOOSE_STONE"]);
});

test("its tags still keep tea out", () => {
  assert.deepEqual(readProduct(rawProduct(gem({ title: "Pekoe Gift Box", descriptionHtml: "", tags: ["Ceylon Tea"] }))), []);
});
