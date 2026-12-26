import assert from "node:assert/strict";
import { test } from "node:test";
import { boxOf, dropCrumbs, fillInside, lightTable, placed, sharpen, widen } from "../cutout";

/** '#' the piece, '+' its soft edge, '.' background. */
const mask = (rows: string[]) => Uint8Array.from(rows.join(""), (c) => (c === "#" ? 255 : c === "+" ? 100 : 0));
const drawn = (m: Uint8Array, w: number) => Array.from({ length: m.length / w }, (_, y) => Array.from(m.slice(y * w, (y + 1) * w), (v) => (v >= 200 ? "#" : v > 0 ? "+" : ".")).join(""));

test("crumbs beside the piece go, its soft edge stays", () => {
  const big = Array.from({ length: 8 }, () => "+######+......");
  const m = mask([...big, "..............", "...........#.."]);
  dropCrumbs(m, 14, 10);
  assert.deepEqual(drawn(m, 14), [...big, "..............", ".............."]);
});

test("a pair of earrings is two parts, and both stay", () => {
  const m = mask(["##..##", "##..##"]);
  dropCrumbs(m, 6, 2);
  assert.deepEqual(boxOf(m, 6, 2), { x: 0, y: 0, w: 6, h: 2 });
});

test("a bright facet is filled, the outside isn't", () => {
  const m = mask(["......", ".####.", ".#..#.", ".#..#.", ".####.", "......"]);
  fillInside(m, 6, 6);
  assert.deepEqual(drawn(m, 6), ["......", ".####.", ".####.", ".####.", ".####.", "......"]);
});

test("nothing there is nothing", () => {
  assert.equal(boxOf(new Uint8Array(9), 3, 3), null);
});

test("the box grows, but never out of the photo", () => {
  assert.deepEqual(widen({ x: 100, y: 0, w: 100, h: 160 }, { w: 320, h: 320 }, { w: 1600, h: 800 }, 0.1), { x: 446, y: 0, w: 608, h: 454 });
});

test("the edge gets clean, the middle stays", () => {
  const m = Uint8Array.from([0, 60, 128, 220, 255]);
  sharpen(m);
  assert.equal(m[0], 0);
  assert.equal(m[1], 0);
  assert.ok(m[2] > 60 && m[2] < 128);
  assert.deepEqual([...m.slice(3)], [255, 255]);
});

test("light is limited and leaves the balance of the colours", () => {
  assert.deepEqual([...lightTable(0)], Array.from({ length: 256 }, (_, i) => i));
  assert.deepEqual([lightTable(10)[100], lightTable(10)[50]], [110, 55]);
  assert.equal(lightTable(90)[100], 115);
});

test("the whole piece is in the picture, and a chain stays at its edge", () => {
  const photo = { w: 1000, h: 1000 };
  const f = placed({ x: 400, y: 400, w: 200, h: 100 }, photo, 1000, 1000, 1);
  assert.equal(f.scale, 3.7);
  assert.deepEqual([f.x, f.y], [500, 500]);
  assert.equal(placed({ x: 400, y: 400, w: 200, h: 100 }, photo, 1000, 1000, 9).scale, 5, "never bigger than the picture");
  const chain = placed({ x: 300, y: 0, w: 300, h: 800 }, photo, 1080, 1920, 1);
  assert.equal(chain.y, (800 * chain.scale) / 2, "its top is the top of the picture");
});
