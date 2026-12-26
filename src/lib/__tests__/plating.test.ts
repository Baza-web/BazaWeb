import { test } from "node:test";
import assert from "node:assert/strict";
import { finishesOf } from "../plating";

test("silver in three plated colours is recognised, however the shop writes it", () => {
  assert.deepEqual(finishesOf(["Silver", "Yellow Gold", "Rose Gold", "Rhodium"], null), ["SILVER", "YELLOW", "ROSE", "WHITE"]);
  assert.deepEqual(finishesOf(["Gold-Plated", "Sterling Silver", "Rose Gold-Plated"], null), ["YELLOW", "SILVER", "ROSE"]);
  assert.deepEqual(finishesOf(["Yellow gold", "Rose gold"], "925 sterling silver"), ["YELLOW", "ROSE"]); // the plain one is sold out
});

test("solid gold, sizes and stones are never called plated", () => {
  assert.equal(finishesOf(["Yellow Gold", "White Gold"], "18k gold"), null);
  assert.equal(finishesOf(["Yellow Gold", "White Gold"], null), null);
  assert.equal(finishesOf(["Silver", "18k Yellow Gold"], null), null);
  assert.equal(finishesOf(["Rhodium", "White Gold"], "silver"), null); // two for one colour
  assert.equal(finishesOf(["50g", "100g"], null), null);
  assert.equal(finishesOf(["Silver"], null), null);
  assert.equal(finishesOf([], "silver"), null);
});
