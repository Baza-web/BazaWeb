import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { MARKET_PAGES, SELLER_PAGES, isOsPage } from "../addresses";

test("every signed-in page has an address", () => {
  const pages = readdirSync("src/app/(app)", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `/${d.name}`);
  assert.ok(pages.length > 30);
  assert.deepEqual(pages.filter((p) => !isOsPage(p) && !SELLER_PAGES.test(p)), []);
});

test("a seller's own pages stay on the marketplace, the stock system does not", () => {
  for (const p of ["/inventory/marketplace", "/inventory/marketplace/brands/abc", "/my-shop/new", "/market-orders/1", "/settings/plan"]) assert.equal(isOsPage(p), false, p);
  for (const p of ["/inventory", "/inventory/abc", "/sales/new", "/dashboard", "/pricing", "/platform-admin/shops"]) assert.equal(isOsPage(p), true, p);
  for (const p of ["/", "/login", "/help", "/listing/abc", "/market/share.jpg", "/api/auth/google", "/q/abc", "/shop"]) assert.equal(isOsPage(p), false, p);
  assert.equal(MARKET_PAGES.test("/shop"), false);
});
