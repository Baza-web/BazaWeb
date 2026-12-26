import assert from "node:assert/strict";
import test from "node:test";
import { colourDistance, colourLabel, colourParam, gemColour, parseColour } from "../gemColour";
import { GEM_DETAIL_FIELDS, stoneFacts, stonePaperRows } from "../gemDetails";

const square = (color: string | null, gemstoneType: string | null = null, name: string | null = null) => {
  const c = gemColour({ color, gemstoneType, name });
  return c && colourParam(c);
};

test("every colour the ERP suggests lands on the right square, or on none", () => {
  const suggested = GEM_DETAIL_FIELDS.find((f) => f.key === "color")!.suggestions.map((s) => [s, square(s)]);
  assert.deepEqual(Object.fromEntries(suggested), {
    "Royal blue": "blue-deep", "Cornflower blue": "blue", "Light blue": "blue-light", Teal: "teal", Yellow: "yellow", Pink: "pink",
    Purple: "purple", Orange: "orange", White: null, Padparadscha: "peach", "Pigeon blood red": "red-deep", "Vivid red": "red",
    "Pinkish red": "red", "Vivid green": "green", "Bluish green": "green", "Parti colour": null, "Colour change": null,
  });
});

test("the kind of stone and the name help only when no colour is stated", () => {
  assert.equal(square("Pink", "Blue Sapphire"), "pink");
  assert.equal(square(null, "Blue Sapphire"), "blue");
  assert.equal(square(null, "Tanzanite"), "violet");
  assert.equal(square(null, "Sapphire", "Yellow sapphire, cushion"), "yellow");
  assert.equal(square("Parti colour", "Blue Sapphire"), null, "a stone of several colours isn't filed under one");
});

test("metals and cuts are not colours", () => {
  assert.equal(square(null, "Diamond", "Rose gold ring, rose cut"), null);
  assert.equal(square(null, "Sapphire", "Sapphire ring in 18K yellow gold"), null);
  assert.equal(square(null, "Ruby", "Emerald-cut ruby"), "red");
  assert.equal(square(null, "Diamond", "Emerald cut diamond"), null);
});

test("neighbours on the chart, round the circle", () => {
  const near = (wanted: string, stone: string) => colourDistance(parseColour(wanted)!, parseColour(stone));
  assert.equal(near("blue-deep", "blue-deep"), 0);
  assert.equal(near("blue-deep", "blue-light"), 2);
  assert.equal(near("red", "magenta"), 10);
  assert.equal(near("blue", "green"), null);
  assert.equal(colourDistance(parseColour("blue")!, null), null);
});

test("the address: known colours only", () => {
  assert.deepEqual(parseColour("teal-deep"), { hue: "teal", depth: "deep" });
  assert.deepEqual(parseColour("teal-x"), { hue: "teal", depth: null });
  assert.equal(parseColour("<b>"), null);
  assert.equal(colourLabel({ hue: "blue", depth: "deep" }), "Deep blue");
  assert.equal(colourLabel({ hue: "blue", depth: "medium" }), "Blue");
});

test("a loose stone's label says what the seller left out", () => {
  const blank = { category: "LOOSE_STONE", color: null, gemstoneType: "Ruby", caratWeight: null, metal: null, origin: null, treatment: null, dimensionsMm: null, certification: null, certificates: [] };
  const label = (piece: object) => Object.fromEntries(stonePaperRows({ ...blank, ...piece }).map((r) => [r.label, r.value + (r.look ? " !" : "")]));
  assert.deepEqual(label({}), { Weight: "Not stated", Treatment: "Not stated !", Origin: "Not stated", Report: "None shown" });
  assert.deepEqual(label({ caratWeight: 2, color: "Royal blue", treatment: "Unheated", origin: "Sri Lanka", certificates: [{}] }), { Weight: "2 ct", Colour: "Royal blue", Treatment: "Unheated", Origin: "Sri Lanka", Report: "Partner lab" });
  assert.equal(label({ treatment: "Heated" }).Treatment, "Heated");
  assert.equal(stoneFacts({ ...blank, treatment: "None (natural)" })[1].text, "No treatment");
  assert.equal(stoneFacts({ ...blank, treatment: "None, glass filled" })[1].text, "None, glass filled");
  assert.equal(label({ certification: "GIA" }).Report, "GIA, says seller");
  assert.equal(label({ certification: "Colombo lab 12" }).Report, "Stated by seller");
  const card = (piece: object) => stoneFacts({ ...blank, ...piece }).at(-1)!.text;
  const grs = (checkedAt: Date | null) => ({ labName: "GRS", checkedAt });
  assert.equal(card({ reports: [grs(null)] }), "GRS report, says seller");
  assert.equal(card({ reports: [{ labName: "GIA", checkedAt: null }, grs(new Date())] }), "Verified by GRS");
  assert.equal(card({ reports: [grs(new Date())], certificates: [{}] }), "Partner lab certificate");
  assert.equal(card({ certification: "Colombo lab 12" }), "Report stated by seller");
  assert.deepEqual(label({ category: "RING", gemstoneType: null, metal: "Gold 18K" }), { Metal: "Gold 18K" });
});
