import assert from "node:assert/strict";
import test from "node:test";
import { arrangeListings, categoriesForWord, isSearching, marketHref, parseMarketQuery, parseSaved, searchWords } from "../marketSearch";

const query = (params: Record<string, string> = {}) => parseMarketQuery(params);
const piece = (id: string, price: number | null, caratWeight: number | null, day: number, certificates: unknown[] = [], stone: Partial<Record<"treatment" | "color" | "gemstoneType", string>> = {}) => ({
  name: `Piece ${id}`, treatment: null, color: null, gemstoneType: null, ...stone,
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

test("weight, treatment and colour: only what the seller stated counts", () => {
  const stones = [
    piece("a", 1, 3, 1, [], { treatment: "Unheated", color: "Royal blue" }),
    piece("b", 1, 2.4, 2, [], { treatment: "Unheated, glass filled", color: "Teal" }),
    piece("c", 1, null, 3, [], { gemstoneType: "Ruby" }),
    piece("d", 1, 5.2, 4, [], { treatment: "Not tested", color: "Light blue" }),
  ];
  const ids = (params: Record<string, string>) => arrangeListings(stones, query(params), (p) => p.amount).map((p) => p.id).join("");
  assert.equal(ids({ weight: "2-3" }), "ba");
  assert.equal(ids({ weight: "3-5" }), "a");
  assert.equal(ids({ weight: "5" }), "d");
  assert.equal(ids({ weight: "9-1" }), "dcba");
  assert.equal(ids({ untreated: "1" }), "a");
  assert.equal(ids({ colour: "blue-deep" }), "adb", "the square itself, then its shades, then the hue beside it");
  assert.equal(ids({ colour: "red" }), "c");
  assert.equal(marketHref("/", query({ colour: "blue-deep", weight: "2-3", untreated: "1" })), "/?colour=blue-deep&weight=2-3&untreated=1");
});

test("the front page is what a visitor sees when nothing is asked for", () => {
  assert.equal(isSearching(query()), false);
  assert.equal(isSearching(query({ colour: "mud", weight: "x", utm_source: "whatsapp" })), false);
  assert.equal(isSearching(query({ all: "1" })), true);
  assert.equal(isSearching(query({ colour: "blue" })), true);
});
