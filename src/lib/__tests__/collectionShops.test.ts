import assert from "node:assert/strict";
import test from "node:test";
import { MAIN_SHOP, OWN_SHOP, adviceFor, brandFor, brandOrder, isFoodName, openingOrder, shopsWeHave } from "../collectionShops";
import { readProduct } from "../shopifyStones";

const c = (title: string, handle: string, count: number | null = 10) => ({ title, handle, count });

test("tea and spices can never be ticked", () => {
  for (const [t, h] of [["Ceylon Tea", "ceylon-tea"], ["Ceylon Spices", "ceylon-spices"], ["Spices & Tea", "spices-tea"], ["Gifts", "ceylon-tea-gifts"]]) assert.deepEqual([adviceFor(c(t, h)).tick, adviceFor(c(t, h)).never], [false, true], t);
  for (const t of ["Teal Sapphire", "Steampunk Rings", "Tea rose garnets"]) assert.equal(isFoodName(t), false, t);
});

test("real shelves are ticked, lists are not", () => {
  for (const t of ["Blue Sapphire", "Rings For Him", "Earrings", "Rare Collection", "Maison D'or Rings", "Personalised Jewellery", "Ruby", "Fingerprint Necklaces"]) assert.equal(adviceFor(c(t, "x")).tick, true, t);
  for (const t of ["Shop All", "Christmas Sale", "Best Sellers", "Best Selling Rings", "New Arrivals", "Trending Styles", "For Her", "Drafts", "Gift Vouchers", "Gemstone Weekly Auctions", "Craft Supplies & Tools", "Gemstones Wholesale B2B Collection", "Maison D'Or – Design Book"]) {
    const a = adviceFor(c(t, "x"));
    assert.deepEqual([a.tick, a.never], [false, false], t);
    assert.ok(a.why);
  }
  assert.equal(adviceFor(c("Ruby", "ruby", 0)).tick, false);
});

test("a brand we have gets its own collection, once", () => {
  const all = [c("Sterling Silver", "silver-boutique-collection", 379), c("Maison D'or Rings", "maison-dor-rings", 23), c("Maison D'or - Bespoke High Jewelry", "maison-dor-handmade-jewelry", 43), c("Maison D'Or – Design Book", "maison-dor-design-book", 82), c("Ruby", "red-stones", 7)];
  const got = shopsWeHave(all, [{ id: "s", name: "Silver Boutique" }, { id: "m", name: "Maison Dor" }, { id: "r", name: "ruby" }, { id: "g", name: "Gem Boutique" }]);
  assert.deepEqual([...got].map(([h, b]) => [h, b.id]), [["silver-boutique-collection", "s"], ["maison-dor-handmade-jewelry", "m"], ["red-stones", "r"]]);
});

test("smallest first, unknown sizes last, a house brand before its own parts", () => {
  assert.deepEqual(openingOrder([c("Sapphire", "a", 549), c("?", "b", null), c("Ruby", "c", 7)], new Map()).map((x) => x.title), ["Ruby", "Sapphire", "?"]);
  const all = [c("Bespoke", "maison-dor-bespoke", 43), c("M Rings", "maison-dor-rings", 23), c("Ruby", "ruby", 7), c("Kids", "kids", 30)];
  assert.deepEqual(openingOrder(all, new Map([["maison-dor-bespoke", { id: "m", name: "Maison Dor" }]])).map((x) => x.title), ["Ruby", "Bespoke", "M Rings", "Kids"]);
});

test("tea in a jewellery collection is left out, a stone never is", () => {
  const product = (title: string, tags: string[], body = "") => ({ id: 1, title, handle: "x", body_html: body, tags, product_type: "", variants: [{ id: 2, title: "Default Title", price: "100", available: true }], images: [] });
  assert.equal(readProduct(product("Pekoe 1 - Ceylon Black Tea", ["ceylon tea", "black tea"])).length, 0);
  assert.equal(readProduct(product("Organic Whole Nutmeg", ["ceylon herbs", "natural spices"])).length, 0);
  assert.equal(readProduct(product("Silver Tea Leaf Pendant", ["silver"])).length, 1);
  assert.equal(readProduct(product("Blue Sapphire 1.20 Carats", ["ceylon tea"], "<p>STONE: Sapphire<br>WEIGHT: 1.20 Carats</p>")).length, 1);
});

test("each collection goes to the brand it is for, the rest to the main shop", () => {
  const brands = [{ id: "g", name: "Gem Boutique" }, { id: "s", name: "Silver Boutique" }, { id: "m", name: "Maison Dor" }, { id: "t", name: "ThaiLanka Gems" }];
  const to = (title: string, handle = "x") => brandFor(c(title, handle), brands);
  for (const t of ["Gemstones", "Ruby", "Blue Sapphire", "Alexandrite & Chrysoberyl", "Semi-Precious", "Fancy Sapphires"]) assert.equal(to(t), "g", t);
  assert.equal(to("Rare Collection", "rare-gemstone-collection"), "g");
  for (const t of ["Personalised Jewellery", "Name Necklaces", "Initial Jewellery", "Engraved Necklaces", "Fingerprint Necklaces", "Locket Necklaces"]) assert.equal(to(t), "s", t);
  for (const t of ["Maison D'or Rings", "Maison D’Or Jewelry Stones"]) assert.equal(to(t), "m", t);
  for (const t of ["Rings", "Necklaces", "Bracelets For Him", "Sapphire Rings", "Charm Jewellery", "Kids", "Birthstone Necklaces"]) assert.equal(to(t), MAIN_SHOP, t);
  // Silver Boutique makes pieces to order; the big collection of ready-made silver isn't that, whatever its address says.
  assert.equal(to("Sterling Silver", "silver-boutique-collection"), MAIN_SHOP);
  assert.equal(brandFor(c("Ruby", "ruby"), []), MAIN_SHOP);
});

test("brands before the main shop, the biggest collection of a shop first", () => {
  const all = [c("Rings", "rings", 142), c("Ruby", "ruby", 7), c("Gemstones", "gems", 587), c("Names", "names", 7), c("Personalised", "pers", 115), c("Kids", "kids", 10), c("Rare", "rare", 26), c("Teal", "teal", 57)];
  const goes: Record<string, string> = { rings: MAIN_SHOP, kids: MAIN_SHOP, ruby: "g", gems: "g", names: "s", pers: "s", rare: OWN_SHOP, teal: OWN_SHOP };
  assert.deepEqual(brandOrder(all, (x) => goes[x.handle]).map((x) => x.title), ["Rare", "Teal", "Personalised", "Names", "Gemstones", "Ruby", "Rings", "Kids"]);
});
