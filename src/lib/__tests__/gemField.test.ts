import assert from "node:assert/strict";
import { test } from "node:test";
import { HUES } from "../gemColour";
import { GEM_FIELDS, NO_COLOUR, gemField } from "../gemField";
import { SHOWPIECES, stoneOfTheDay } from "../../components/market/showpieces";

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("the writing can be read on every stone's colour", () => {
  for (const { field, ink } of [...HUES.map((h) => GEM_FIELDS[h]), NO_COLOUR]) assert.ok(contrast(field, ink) >= 4.5, `${ink} on ${field}: ${contrast(field, ink).toFixed(2)}`);
});

test("a piece without a stated colour gets the quiet grey", () => {
  assert.equal(gemField(null), NO_COLOUR);
  assert.equal(gemField(undefined), NO_COLOUR);
});

test("every stone on the front page has its colour in the chart", () => {
  for (const s of SHOWPIECES) assert.ok(GEM_FIELDS[s.hue], s.key);
});

test("the front page opens on another stone each day, from midnight in Colombo", () => {
  const at = (iso: string) => stoneOfTheDay(new Date(iso));
  assert.equal(at("2026-12-25T18:29:59Z"), at("2026-12-25T00:00:00Z"));
  assert.notEqual(at("2026-12-25T18:29:59Z"), at("2026-12-25T18:30:00Z"));
  const week = Array.from({ length: SHOWPIECES.length }, (_, i) => stoneOfTheDay(new Date(Date.UTC(2027, 0, 1 + i))));
  assert.equal(new Set(week).size, SHOWPIECES.length);
});
