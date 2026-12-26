import assert from "node:assert/strict";
import { test } from "node:test";
import { choicesOf, priceSeen, startsAt } from "../choices";
import { changesFor, isPublicHost, photoAt, plainText, planShelf, readProduct, sameProduct, storeAddress, type KnownStone, type ShopifyPiece, type StockSide } from "../shopifyStones";

const product = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  title: `Natural Yellow Sapphire 1.3${id}ct - (UH)`,
  handle: `stone-${id}`,
  body_html: `<p>A natural yellow sapphire.</p>\n<p>STONE: Yellow Sapphire<br>\nWEIGHT: 1.3${id} Carats<br>\nDIMENSIONS: 6.35 x 5.53 x 4.57 mm<br>\nCOLOR: yellow<br>\nCUT: Oval Cut<br>\nTREATMENT: None (Unheated)<br>ORIGIN: Ceylon</p><p>Ask us &amp; see.</p>`,
  product_type: "",
  created_at: "2025-12-29T11:15:34+05:30",
  tags: ["engagement ring"],
  images: [{ src: "https://cdn.shopify.com/s/files/1/a.jpg?v=1" }, { src: "http://elsewhere.example.com/b.jpg" }],
  variants: [{ id: id + 1000, title: "Default Title", sku: `GB${id}`, price: "203900.00", available: true }],
  ...over,
});
const one = (over: Record<string, unknown> = {}) => readProduct(product(1, over))[0];
const body = (lines: string) => ({ body_html: `<p>${lines}</p>` });

test("a stone is read the way it is written in Shopify", () => {
  const p = one();
  assert.equal(p.name, "Natural Yellow Sapphire 1.31ct");
  assert.equal(p.category, "LOOSE_STONE"); // though it is tagged "engagement ring"
  assert.equal(p.price, 203900);
  assert.deepEqual(p.images, ["https://cdn.shopify.com/s/files/1/a.jpg?v=1"]);
  assert.equal(p.text, "A natural yellow sapphire.\nAsk us & see.");
  assert.deepEqual(p.details, { gemstoneType: "Yellow Sapphire", caratWeight: 1.31, cut: "Oval", clarity: null, certification: null, color: "Yellow", origin: "Ceylon (Sri Lanka)", treatment: "Unheated", dimensionsMm: "6.35 × 5.53 × 4.57", metalType: null });
  assert.equal(p.listedAt.toISOString(), "2025-12-29T05:45:34.000Z");
  assert.deepEqual(p.doubts, []);
});

test("what is said two ways is left out and reported, never guessed", () => {
  const weight = one({ title: "Sapphire 2.35ct - (H)", ...body("WEIGHT: 12.35<br>TREATMENT: Standard heat") });
  assert.equal(weight.details.caratWeight, null);
  assert.equal(weight.details.treatment, "Heated");
  assert.equal(weight.doubts.length, 1);
  const heated = one({ title: "Sapphire 1.00ct - (H)", ...body("TREATMENT: None (Unheated)") });
  assert.equal(heated.details.treatment, null);
  assert.match(heated.doubts[0], /heated/);
});

test("treatment: the mark in the name helps where the text doesn't settle it", () => {
  const treated = (mark: string, text: string) => one({ title: `Sapphire 1.00ct${mark}`, ...body(text) }).details.treatment;
  assert.equal(treated(" - (UH)", "no line here"), "Unheated");
  assert.equal(treated(" - (UH)", "TREATMENT: Uneated"), "Unheated");
  assert.equal(treated("", "TREATMENT: Totally Unheated"), "Unheated");
  assert.equal(treated("", "TREATMENT: Heated"), "Heated");
  // Never turned into something better than what was written.
  assert.equal(treated("", "TREATMENT: Unheated, glass filled"), "Unheated, glass filled");
  assert.equal(treated("", "TREATMENT: Heated with residue"), "Heated with residue");
  assert.equal(treated("", "TREATMENT: Beryllium heated"), "Beryllium heated");
  assert.equal(treated("", "nothing said"), null);
});

test("pairs, places that are no place, jewellery and broken rows", () => {
  assert.equal(one({ title: "Sapphire Pair 1.86/1.88ct", ...body("x") }).details.caratWeight, null);
  assert.equal(one({ title: "Mint Sapphire Mix Match Pair", ...body("x") }).category, "LOOSE_STONE");
  assert.equal(one({ title: "Gift Card", ...body("x") }).category, "OTHER");
  assert.equal(one(body("ORIGIN: Natural Earth-Mined")).details.origin, null);
  const two = [{ id: 1, title: "A", sku: "S-A", price: "10", available: true }, { id: 2, title: "B", sku: "", price: "0", available: true }];
  assert.deepEqual(readProduct(product(2, { variants: two })).map((r) => [r.name, r.sku, r.available, r.choiceNames]), [["Natural Yellow Sapphire 1.32ct, A", "S-A", true, []], ["Natural Yellow Sapphire 1.32ct, B", "SH-2", false, []]]);
  for (const bad of [null, 5, {}, { id: 1 }, product(3, { variants: "no" }), product(3, { id: "1;x" })]) assert.deepEqual(readProduct(bad), []);
});

const metals = (...rows: [string, string, boolean][]) => ({ title: "Silver Band", product_type: "Rings", ...body("Material: 925 sterling silver, handcrafted in Sri Lanka<br>Stones: cubic zirconia (CZ)<br>Size: adjustable<br>Good to know"), variants: rows.map(([title, price, available], i) => ({ id: i + 1, title, sku: "", price, available })) });

test("a ring in several metals is one piece with a choice", () => {
  const [ring, ...more] = readProduct(product(2, metals(["Rose Gold", "120", true], ["Silver", "100", true], ["Rhodium", "90", false], ["Gold", "0", true])));
  assert.equal(more.length, 0);
  assert.deepEqual([ring.name, ring.category, ring.variantId, ring.sku, ring.price, ring.available], ["Silver Band", "RING", "2", "SH-2", 100, true]);
  assert.deepEqual([ring.choiceNames, ring.choicePrices], [["Rose Gold", "Silver"], [120, 100]]); // only what can be bought
  assert.equal(ring.details.metalType, "925 sterling silver");
  assert.equal(ring.details.gemstoneType, "Cubic zirconia (CZ)");
  assert.equal(ring.text, "Size: adjustable\nGood to know"); // a size that is no measurement stays in the words
  assert.equal(readProduct(product(2, metals(["Silver", "100", false], ["Gold", "120", false])))[0].available, false);
  const now = { ...ring, choiceNames: ["Silver"], choicePrices: [100] };
  assert.deepEqual(changesFor(now, item(ring), ring.details), { choiceNames: ["Silver"], choicePrices: [100] });
});

test("a second metal added later is still the same piece", () => {
  const before = readProduct(product(2, metals(["Silver", "100", true])));
  const after = readProduct(product(2, metals(["Silver", "100", true], ["Gold", "120", true])));
  assert.deepEqual(sameProduct(before, after), [{ from: "1", to: "2" }]);
  assert.deepEqual(sameProduct(after, after), []);
  assert.deepEqual(sameProduct([{ variantId: "8", productId: "2" }, { variantId: "9", productId: "2" }], after), []); // two pieces can't become one
});

test("the price of each choice counts only while the lowest is the asking price", () => {
  const ring = { choiceNames: ["Rose Gold", "Silver"], choicePrices: [120, 100] };
  const lkr = (amount: number) => ({ amount, currency: "LKR" as const });
  assert.deepEqual(choicesOf(ring, lkr(100)).map((c) => c.price?.amount), [120, 100]);
  assert.equal(startsAt(choicesOf(ring, lkr(100))), true);
  assert.deepEqual(choicesOf(ring, lkr(80)).map((c) => c.price?.amount), [80, 80]); // somebody typed another price here
  assert.equal(startsAt(choicesOf(ring, lkr(80))), false);
  assert.deepEqual(choicesOf(ring, null).map((c) => c.price), [null, null]); // price on request: none of them leaves the server
  assert.notEqual(priceSeen(lkr(100), choicesOf(ring, lkr(100))), priceSeen(lkr(100), choicesOf({ ...ring, choicePrices: [130, 100] }, lkr(100))));
});

test("a description becomes words, never a page", () => {
  assert.equal(plainText('<p>A<script>alert(1)</script> <b>b</b>&nbsp;&#8217;</p><img src=x onerror="y">&lt;i&gt;'), "A b ’\n<i>");
});

test("only the address of a public shop is ever visited", () => {
  assert.deepEqual(storeAddress("https://www.example.com/collections/Gem-Stones?page=2"), { store: "www.example.com", collection: "gem-stones" });
  assert.deepEqual(storeAddress(" shop.myshopify.com "), { store: "shop.myshopify.com", collection: null });
  for (const bad of ["", "localhost", "http://127.0.0.1", "10.0.0.5", "http://[::1]/", "2130706433", "db", "app.internal", "printer.local", "https://a.com:8080", "https://u:p@a.com", "file:///etc/passwd", "a..com"]) assert.equal(storeAddress(bad), null, bad);
  assert.equal(isPublicHost("169.254.169.254"), false);
});

test("a smaller copy is asked of Shopify's server only", () => {
  assert.equal(photoAt("https://cdn.shopify.com/a.jpg?v=1", 300), "https://cdn.shopify.com/a.jpg?v=1&width=300");
  assert.equal(photoAt("/uploads/a.jpg", 300), "/uploads/a.jpg");
});

// --- what has to change ------------------------------------------------------

const NOW = new Date("2026-12-25T12:00:00Z");
const item = (p: ShopifyPiece, over: Partial<StockSide> = {}): StockSide => ({ id: `item-${p.variantId}`, sku: p.sku, status: "IN_STOCK", visibility: "PUBLIC", name: p.name, images: p.images, onlineDescription: p.text, choiceNames: p.choiceNames, choicePrices: p.choicePrices, price: p.price, ...p.details, ...over });
const known = (p: ShopifyPiece, over: Partial<KnownStone> = {}, its: Partial<StockSide> = {}): KnownStone => ({ variantId: p.variantId, item: item(p, its), seen: p.details, doubts: p.doubts, offAt: null, offFrom: null, missedAt: null, ...over });
const pieces = Array.from({ length: 30 }, (_, i) => readProduct(product(i + 1))[0]);
const plan = (now: ShopifyPiece[], had: KnownStone[], stock: StockSide[] = [], sure = false) => planShelf(now, had, new Map(stock.map((s) => [s.sku, s])), NOW, sure);
const nothing = { add: [], join: [], change: [], seen: [], off: [], on: [], missed: [], found: [], held: null };

test("nothing changed in Shopify: nothing changes here", () => {
  assert.deepEqual(plan(pieces, pieces.map((p) => known(p))), nothing);
});

test("the first time: new ones are added, the same code is joined, sold out ones stay away", () => {
  const [a, b, c, d] = pieces;
  const first = plan([a, { ...b, available: false }, c, { ...d, sku: a.sku }], [], [item(c, { name: "My name", price: 5, caratWeight: 9, visibility: "SHOP" })]);
  assert.deepEqual(first.add.map((p) => p.sku), ["GB1", "GB1-1004"]); // two products with one code
  assert.equal(first.join.length, 1);
  assert.deepEqual(first.join[0].change, { name: c.name, price: c.price }); // the weight in stock is kept
  assert.deepEqual(plan([a], [], [item(a, { linked: true })]).add.map((p) => p.sku), ["GB1-1001"]); // that code belongs to another product
  assert.deepEqual(plan([a], [], [item(a, { status: "SOLD", name: "old" })]).join[0].change, {}); // sold here: left alone
});

test("price, name, photos and words follow Shopify; details only when Shopify changed them", () => {
  const [a] = pieces;
  assert.deepEqual(changesFor(a, item(a, { price: 1, name: "typed here" }), a.details), { price: a.price, name: a.name });
  assert.deepEqual(changesFor(a, item(a, { caratWeight: 1.1 }), a.details), {}); // recut here
  assert.deepEqual(changesFor({ ...a, details: { ...a.details, caratWeight: 1.2 } }, item(a, { caratWeight: 1.1 }), a.details), { caratWeight: 1.2 });
  assert.deepEqual(changesFor({ ...a, images: [], text: null }, item(a), a.details), {}); // an empty answer wipes nothing
  assert.deepEqual(changesFor(a, item(a, { price: null }), a.details), { price: a.price }); // priced in another currency before
});

test("a first photo made here stays first, also when Shopify's photos change", () => {
  const [a] = pieces;
  const ownCover = "/uploads/inventory/white.jpg";
  const mine = item(a, { ownCover, images: [ownCover, ...a.images] });
  assert.deepEqual(changesFor(a, mine, a.details), {});
  const newer = ["https://cdn.shopify.com/new.jpg"];
  assert.deepEqual(changesFor({ ...a, images: newer }, mine, a.details), { images: [ownCover, ...newer] });
  assert.deepEqual(changesFor(a, item(a, { ownCover, images: a.images }), a.details), {}); // taken out by hand
});

test("sold in Shopify: off at once; back again: as it was seen before", () => {
  const [a, b] = pieces;
  assert.deepEqual(plan([{ ...a, available: false }, b], [known(a), known(b)]).off, [{ variantId: a.variantId, itemId: `item-${a.variantId}`, why: "SOLD", from: "PUBLIC" }]);
  const off = known(a, { offAt: NOW, offFrom: "TRADE" }, { visibility: "SHOP" });
  assert.deepEqual(plan([{ ...a, available: false }], [off]), nothing);
  assert.deepEqual(plan([a], [off]).on.map((o) => o.to), ["TRADE"]);
});

test("hidden by the shop stays hidden, deleted stays deleted, sold here never comes back", () => {
  const [a, b, c] = pieces;
  const next = plan([a, b, c], [known(a, {}, { visibility: "SHOP" }), known(b, { item: null }), known(c, {}, { status: "SOLD", name: "as sold", price: 1 })]);
  assert.deepEqual(next, nothing);
});

test("missing from the list: off only the second time", () => {
  const [a, b] = pieces;
  assert.deepEqual(plan([b], [known(a), known(b)]), { ...nothing, missed: [a.variantId] });
  const long = new Date(NOW.getTime() - 600_000);
  assert.deepEqual(plan([b], [known(a, { missedAt: long }), known(b)]).off.map((o) => o.why), ["GONE"]);
  assert.deepEqual(plan([a, b], [known(a, { missedAt: long }), known(b)]).found, [a.variantId]);
});

test("too many gone at once: held until the owner is sure", () => {
  const had = pieces.map((p) => known(p));
  const closed = pieces.map((p, i) => (i < 20 ? { ...p, available: false } : p));
  assert.equal(plan(closed, had).held, 20);
  assert.equal(plan(closed, had, [], true).held, null);
  assert.equal(plan(pieces.map((p, i) => (i < 9 ? { ...p, available: false } : p)), had).held, null);
  const gone = pieces.map((p) => known(p, { missedAt: new Date(NOW.getTime() - 600_000) }));
  assert.equal(plan([], gone).held, 30);
});
