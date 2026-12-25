import assert from "node:assert/strict";
import { test } from "node:test";
import { checksForBuyers, isCheckedSeller, mayReview, ratingWords, starFill, returnPromise, returnUntil, returnWords } from "../marketTrustRules";

const now = new Date("2026-12-26T10:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

test("half a check is no badge, and buyers read only what was done", () => {
  for (const checks of [[], ["IDENTITY"], ["CONTACT"], ["LICENCE"], ["IDENTITY", "LICENCE"], ["SOMETHING"]]) {
    assert.equal(isCheckedSeller(checks), false, checks.join());
    assert.deepEqual(checksForBuyers(checks), []);
  }
  assert.equal(checksForBuyers(["CONTACT", "IDENTITY"]).length, 2);
  assert.match(checksForBuyers(["CONTACT", "IDENTITY", "LICENCE"]).join(), /licence/);
  assert.doesNotMatch(checksForBuyers(["CONTACT", "IDENTITY"]).join(), /licence/);
});

test("the return promise says who pays, and silence is not a promise", () => {
  assert.match(returnWords({ returnDays: null, returnShopPays: true }), /hasn't said/);
  assert.match(returnWords({ returnDays: 0, returnShopPays: true }), /doesn't take a piece back/);
  assert.match(returnWords({ returnDays: 7, returnShopPays: false }), /within 7 days.*You pay/);
  assert.match(returnWords({ returnDays: 14, returnShopPays: true }), /within 14 days.*The shop pays/);
  const rules = { returnDays: 7, returnShopPays: false, returnNote: null };
  assert.notEqual(returnPromise(rules), returnPromise({ ...rules, returnNote: "x" }));
});

test("the days to send it back start when it arrives", () => {
  assert.equal(returnUntil({ returnDays: 7, receivedAt: null }, now), null);
  assert.equal(returnUntil({ returnDays: 0, receivedAt: ago(0) }, now), null);
  assert.equal(returnUntil({ returnDays: null, receivedAt: ago(0) }, now), null);
  assert.equal(returnUntil({ returnDays: 7, receivedAt: ago(7) }, now), null);
  assert.deepEqual(returnUntil({ returnDays: 7, receivedAt: ago(6) }, now), ago(-1));
});

test("a review needs an order that happened, and a shop can't avoid one by leaving it open", () => {
  const o = (status: "ASKED" | "COUNTERED" | "ACCEPTED" | "SENT" | "RECEIVED" | "DECLINED" | "CANCELLED", paidAt: Date | null = null, sentAt: Date | null = null) => mayReview({ status, paidAt, sentAt }, now);
  assert.ok(o("RECEIVED"));
  for (const s of ["ASKED", "COUNTERED", "ACCEPTED", "SENT", "DECLINED", "CANCELLED"] as const) assert.equal(o(s), false, s);
  assert.equal(o("ACCEPTED", ago(20)), false);
  assert.ok(o("ACCEPTED", ago(21)));
  assert.equal(o("SENT", ago(40), ago(20)), false, "counted from the sending");
  assert.ok(o("SENT", null, ago(21)));
  assert.ok(o("CANCELLED", ago(1)), "took the money, then cancelled");
});

test("an average in words", () => {
  assert.equal(ratingWords({ average: 5, count: 1 }), "5.0 of 5, from 1 review");
  assert.equal(ratingWords({ average: 4.666, count: 3 }), "4.7 of 5, from 3 reviews");
  const stars = (average: number) => [1, 2, 3, 4, 5].map((n) => starFill(average, n));
  assert.deepEqual(stars(4.5), [100, 100, 100, 100, 50]); // it used to show five
  assert.deepEqual(stars(4.666), [100, 100, 100, 100, 70]);
  assert.deepEqual(stars(5), [100, 100, 100, 100, 100]);
  assert.deepEqual(stars(1), [100, 0, 0, 0, 0]);
});
