import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCodeWord, encodePriceCode, marginPercent, normaliseCodeWord, priceCodeKey, pricePerCarat, totalFromPerCarat } from "../priceCode";

const WORD = "BLACKHORSE"; // B=1 L=2 A=3 C=4 K=5 H=6 O=7 R=8 S=9 E=0

test("checkCodeWord: ten different letters are accepted, in any case, spaces and hyphens ignored", () => {
  assert.deepEqual(checkCodeWord("BLACKHORSE"), { ok: true, word: "BLACKHORSE" });
  assert.deepEqual(checkCodeWord("black horse"), { ok: true, word: "BLACKHORSE" });
  assert.deepEqual(checkCodeWord(" Black-Horse "), { ok: true, word: "BLACKHORSE" });
  assert.equal(normaliseCodeWord(null), "");
});

test("checkCodeWord: empty, wrong length, non-letters and repeated letters are refused with the reason", () => {
  for (const bad of ["", "   ", null, undefined]) assert.equal(checkCodeWord(bad).ok, false);
  const short = checkCodeWord("HORSE");
  assert.equal(short.ok === false && /exactly 10 letters — this one has 5/.test(short.error), true);
  const long = checkCodeWord("BLACKHORSESX");
  assert.equal(long.ok === false && /this one has 12/.test(long.error), true);
  const digits = checkCodeWord("BLACKH0RSE");
  assert.equal(digits.ok === false && /letters A to Z only/.test(digits.error), true);
  const accent = checkCodeWord("BLÄCKHORSE");
  assert.equal(accent.ok, false);
  const repeat = checkCodeWord("BLACKBOARD"); // B and A twice
  assert.equal(repeat.ok === false && /B, A are repeated/.test(repeat.error), true);
  const one = checkCodeWord("BLACKHORSS");
  assert.equal(one.ok === false && /S is repeated/.test(one.error), true);
});

test("priceCodeKey: letters map to 1,2,…,9,0 in order", () => {
  assert.deepEqual(
    priceCodeKey(WORD).map((k) => k.digit + k.letter),
    ["1B", "2L", "3A", "4C", "5K", "6H", "7O", "8R", "9S", "0E"],
  );
  assert.deepEqual(priceCodeKey("HORSE"), []);
});

test("encodePriceCode: every digit, including zero", () => {
  assert.equal(encodePriceCode(1234567890, WORD), "BLACKHORSE");
  assert.equal(encodePriceCode(250000, WORD), "LKEEEE");
  assert.equal(encodePriceCode(907, WORD), "SEO");
  assert.equal(encodePriceCode(0, WORD), "E");
  assert.equal(encodePriceCode(5, "blackhorse"), "K");
});

test("encodePriceCode: cents are rounded to the nearest whole unit", () => {
  assert.equal(encodePriceCode(1499.49, WORD), "BCSS");
  assert.equal(encodePriceCode(1499.5, WORD), "BKEE");
  assert.equal(encodePriceCode(0.4, WORD), "E");
});

test("encodePriceCode: nothing is shown without a valid word or a usable amount", () => {
  assert.equal(encodePriceCode(250000, null), null);
  assert.equal(encodePriceCode(250000, ""), null);
  assert.equal(encodePriceCode(250000, "HORSE"), null);
  assert.equal(encodePriceCode(250000, "BLACKBOARD"), null);
  assert.equal(encodePriceCode(null, WORD), null);
  assert.equal(encodePriceCode(undefined, WORD), null);
  assert.equal(encodePriceCode(Number.NaN, WORD), null);
  assert.equal(encodePriceCode(Number.POSITIVE_INFINITY, WORD), null);
  assert.equal(encodePriceCode(-1, WORD), null);
  assert.equal(encodePriceCode(1e20, WORD), null);
});

test("pricePerCarat and totalFromPerCarat: two decimals, never a division by zero", () => {
  assert.equal(pricePerCarat(400000, 2.5), 160000);
  assert.equal(pricePerCarat(100000, 3), 33333.33);
  assert.equal(pricePerCarat(0, 2), 0);
  for (const c of [0, -1, null, undefined, Number.NaN]) assert.equal(pricePerCarat(100, c), null);
  assert.equal(pricePerCarat(null, 2), null);
  assert.equal(totalFromPerCarat(160000, 2.5), 400000);
  assert.equal(totalFromPerCarat(33333.33, 3), 99999.99);
  assert.equal(totalFromPerCarat(1250.5, 1.234), 1543.12);
  for (const c of [0, -1, null, undefined, Number.NaN]) assert.equal(totalFromPerCarat(100, c), null);
  assert.equal(totalFromPerCarat(undefined, 2), null);
});

test("per carat → total → per carat stays within a cent per carat", () => {
  for (const [perCt, ct] of [[160000, 2.5], [33333.33, 3], [1250.5, 1.234], [99.99, 0.07]] as const) {
    const total = totalFromPerCarat(perCt, ct)!;
    assert.ok(Math.abs(pricePerCarat(total, ct)! - perCt) <= 0.1, `${perCt} × ${ct}`);
  }
});

test("marginPercent: share of the selling price, one decimal, negative below cost", () => {
  assert.equal(marginPercent(250000, 400000), 37.5);
  assert.equal(marginPercent(100, 300), 66.7);
  assert.equal(marginPercent(400000, 400000), 0);
  assert.equal(marginPercent(500, 400), -25);
  assert.equal(marginPercent(0, 400), 100);
  for (const s of [0, -5, null, undefined, Number.NaN]) assert.equal(marginPercent(100, s), null);
  assert.equal(marginPercent(null, 400), null);
});
