import assert from "node:assert/strict";
import { test } from "node:test";
import { mixShops, shopFace } from "../brandShops";

const business = { name: "Baza", slug: "baza", logoUrl: "/b.png" };
const brand = { id: "g", name: "Gem Boutique", active: true, marketOn: true, marketSlug: "gem-boutique", marketName: null, marketLogoUrl: null };

test("a brand has its own shop only while it is switched on, in use, and has an address", () => {
  assert.deepEqual(shopFace(business, brand), { name: "Gem Boutique", slug: "gem-boutique", logoUrl: null, brandId: "g", by: "Baza" });
  assert.equal(shopFace(business, { ...brand, marketName: "Ceylon Gem Boutique" }).name, "Ceylon Gem Boutique");
  for (const off of [null, { ...brand, marketOn: false }, { ...brand, active: false }, { ...brand, marketSlug: null }]) assert.deepEqual(shopFace(business, off), { ...business, brandId: null, by: null });
});

test("the front page takes one piece from each shop in turn", () => {
  const of = (slug: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${slug}${i}`, business: { slug } }));
  const all = [...of("a", 5), ...of("b", 1), ...of("c", 2)];
  assert.deepEqual(mixShops(all, 6).map((l) => l.id), ["a0", "b0", "c0", "a1", "c1", "a2"]);
  assert.equal(mixShops(all, 50).length, 8);
  assert.deepEqual(mixShops([], 6), []);
});
