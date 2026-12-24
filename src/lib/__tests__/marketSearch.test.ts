import assert from "node:assert/strict";
import test from "node:test";
import { arrangeListings, categoriesForWord, marketHref, parseMarketQuery, parseSaved, searchWords } from "../marketSearch";

const query = (params: Record<string, string> = {}) => parseMarketQuery(params);
const piece = (id: string, price: number | null, caratWeight: number | null, day: number, certificates: unknown[] = []) => ({
  id, price: price === null ? null : { amount: price, currency: "USD" as const }, caratWeight, createdAt: new Date(2026, 0, day), certificates,
});
const pieces = [piece("a", 300, 1, 1), piece("b", null, 5, 2), piece("c", 100, null, 3, [{}]), piece("d", 200, 2, 4)];
const order = (params: Record<string, string>) => arrangeListings(pieces, query(params), (p) => p.amount).map((p) => p.id).join("");

test("nonsense in the address is ignored", () => {
  const q = query({ q: `  blue   sapphire ${"x".repeat(200)}`, category: "nope", min: "-5", max: "abc", sort: "'; drop", page: "-3", certified: "yes" });
  assert.equal(q.q.length, 80);
  assert.deepEqual([q.category, q.min, q.max, q.sort, q.page, q.certified], [null, null, null, "newest", 1, false]);
  assert.equal(query({ min: "1,500" }).min, 1500);
});

test("the address keeps the search, and a changed filter starts at page 1", () => {
  const q = query({ q: "blue", category: "rings", min: "100", page: "3" });
  assert.equal(marketHref("/", q, { min: null }), "/?q=blue&category=rings");
  assert.equal(marketHref("/", q, { page: 4 }), "/?q=blue&category=rings&min=100&page=4");
  assert.equal(marketHref("/shops/x", query()), "/shops/x");
});

test("a hidden price is never in a price range and never placed by its price", () => {
  assert.equal(order({}), "dcba");
  assert.equal(order({ sort: "price-low" }), "cdab");
  assert.equal(order({ sort: "price-high" }), "adcb");
  assert.equal(order({ min: "1" }), "dca");
  assert.equal(order({ max: "250" }), "dc");
  assert.equal(order({ sort: "carat" }), "bdac");
  assert.equal(order({ certified: "1" }), "c");
});

test("plural words find singular pieces", () => {
  assert.deepEqual(searchWords("Blue Sapphires, glass"), ["blue", "sapphire", "glass"]);
  assert.deepEqual(categoriesForWord("ring"), ["RING"]);
  assert.deepEqual(categoriesForWord("earring"), ["EARRING"]);
});

test("the favourites cookie only ever yields ids", () => {
  assert.deepEqual(parseSaved("abcdefghij12.abcdefghij12.<script>.x.klmnopqrst34"), ["abcdefghij12", "klmnopqrst34"]);
  assert.deepEqual(parseSaved(undefined), []);
  assert.equal(parseSaved(Array.from({ length: 200 }, (_, i) => `abcdefghij${i}`).join(".")).length, 60);
});
