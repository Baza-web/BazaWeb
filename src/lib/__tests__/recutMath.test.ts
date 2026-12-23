import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRecutWeights, nextJobNumber, perCarat, recutOutcome, round3 } from "../recutMath";

test("checkRecutWeights: normal recut (lighter or equal) is accepted", () => {
  assert.deepEqual(checkRecutWeights(2.45, 2.1), { ok: true, overridden: false });
  assert.deepEqual(checkRecutWeights(2.45, 2.45), { ok: true, overridden: false });
});

test("checkRecutWeights: zero, negative or missing weight is always refused — no override possible", () => {
  for (const w of [0, -1, Number.NaN]) {
    const r = checkRecutWeights(2.45, w, { confirmed: true, reason: "because" });
    assert.equal(r.ok, false);
    assert.equal(r.ok === false && r.needsOverride, false);
  }
});

test("checkRecutWeights: heavier than sent needs confirmation AND a reason", () => {
  const plain = checkRecutWeights(2.45, 2.5);
  assert.equal(plain.ok, false);
  assert.equal(plain.ok === false && plain.needsOverride, true);
  assert.equal(checkRecutWeights(2.45, 2.5, { confirmed: true }).ok, false);
  assert.equal(checkRecutWeights(2.45, 2.5, { confirmed: true, reason: "  " }).ok, false);
  assert.equal(checkRecutWeights(2.45, 2.5, { confirmed: false, reason: "sent weight was mis-keyed" }).ok, false);
  assert.deepEqual(checkRecutWeights(2.45, 2.5, { confirmed: true, reason: "sent weight was mis-keyed" }), { ok: true, overridden: true });
});

test("recutOutcome: weight lost, fee capitalised into cost, cost per carat recalculated", () => {
  const o = recutOutcome({ weightSent: 2.45, weightReceived: 2.1, costBefore: 180000, fee: 7500 });
  assert.equal(o.weightLost, 0.35);
  assert.equal(o.lossPercent, 14.3);
  assert.equal(o.costAfter, 187500);
  assert.equal(o.costPerCaratBefore, 73469.39); // 180000 / 2.45
  assert.equal(o.costPerCaratAfter, 89285.71); // 187500 / 2.10
});

test("recutOutcome: no fee leaves cost unchanged but cost per carat still rises with the lost weight", () => {
  const o = recutOutcome({ weightSent: 3, weightReceived: 2.5, costBefore: 150000, fee: 0 });
  assert.equal(o.costAfter, 150000);
  assert.equal(o.costPerCaratBefore, 50000);
  assert.equal(o.costPerCaratAfter, 60000);
});

test("recutOutcome: float noise does not leak into weight or money", () => {
  const o = recutOutcome({ weightSent: 1.1, weightReceived: 0.9, costBefore: 0.1, fee: 0.2 });
  assert.equal(o.weightLost, 0.2); // 1.1 - 0.9 = 0.20000000000000007 in floats
  assert.equal(o.costAfter, 0.3); // 0.1 + 0.2 = 0.30000000000000004 in floats
});

test("recutOutcome: a negative fee is never applied as a discount", () => {
  assert.equal(recutOutcome({ weightSent: 2, weightReceived: 1.8, costBefore: 1000, fee: -50 }).costAfter, 1000);
});

test("perCarat never divides by zero", () => {
  assert.equal(perCarat(1000, 0), null);
  assert.equal(perCarat(1000, null), null);
  assert.equal(perCarat(1000, 2), 500);
});

test("round3", () => {
  assert.equal(round3(2.4504), 2.45);
  assert.equal(round3(0.1 + 0.2), 0.3);
});

test("nextJobNumber: per-prefix sequence, padded to 3, based on the highest issued number", () => {
  assert.equal(nextJobNumber("RC", []), "RC-001");
  assert.equal(nextJobNumber("RC", ["RC-001", "RC-002"]), "RC-003");
  // A gap (cancelled job) is never reused, and other prefixes are ignored.
  assert.equal(nextJobNumber("RC", ["RC-001", "RC-007", "LB-020"]), "RC-008");
  assert.equal(nextJobNumber("RC", ["RC-999"]), "RC-1000");
  assert.equal(nextJobNumber("LB", ["RC-005"]), "LB-001");
});
