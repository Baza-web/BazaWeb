import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKOUT_WAYS, payWayNames, payWords, shopPromise, typedPayWays, type ShopPolicies } from "../shopPolicies";

const policies: ShopPolicies = { returnDays: 7, returnShopPays: false, returnNote: null, payWays: ["BANK"], deliveryPolicy: "By courier.\r\nInsured.", shopTerms: null };

test("only ways we know, each once, in our order", () => {
  assert.deepEqual(typedPayWays(["CASH", "BANK", "BANK", "<b>BITCOIN</b>", null, "constructor"]), ["BANK", "CASH"]);
  assert.deepEqual(payWayNames(["KOKO", "gone"]), ["Koko, pay later"]);
  assert.equal(CHECKOUT_WAYS.some((w) => (w.key as string) === "CASH"), false);
});

test("the promise changes with every part, and survives the trip through a form", () => {
  for (const change of [{ returnDays: 14 }, { returnShopPays: true }, { returnNote: "x" }, { payWays: ["BANK", "WISE"] }, { deliveryPolicy: "By post." }, { shopTerms: "x" }] as Partial<ShopPolicies>[]) {
    assert.notEqual(shopPromise(policies), shopPromise({ ...policies, ...change }), JSON.stringify(change));
  }
  assert.doesNotMatch(shopPromise(policies), /[\r\n]/);
  assert.equal(shopPromise(policies), shopPromise({ ...policies, name: "other columns don't count" } as ShopPolicies));
});

test("a buyer reads who is paid, and silence is said", () => {
  assert.match(payWords({ ours: false, ways: ["BANK", "WISE"] }), /pay the shop itself.*Bank transfer; Wise/);
  assert.match(payWords({ ours: false, ways: [] }), /hasn't said/);
  assert.match(payWords({ ours: true, ways: ["CARD"] }), /on GemLog Marketplace.*Visa or Mastercard/);
  assert.doesNotMatch(payWords({ ours: true, ways: [] }), /You can use/);
});
