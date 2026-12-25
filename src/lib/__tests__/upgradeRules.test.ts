import assert from "node:assert/strict";
import { test } from "node:test";
import { accessNow, isTryPlan, mayTry, mayUpgrade, onTrial } from "../upgradeRules";

const now = new Date("2026-12-26T10:00:00Z");
const later = new Date("2026-12-27T10:00:00Z");
const shop = { tools: ["shop"], plan: "FREE" as const, trialPlan: null, trialEndsAt: null, marketStatus: "APPROVED", practiceFilledAt: null };
const trying = { ...shop, trialPlan: "BASIC" as const, trialEndsAt: later };

test("free days open the whole system on that plan, and end to the second by themselves", () => {
  assert.deepEqual(accessNow(shop, now), { tools: ["shop"], plan: "FREE" });
  assert.deepEqual(accessNow(trying, now), { tools: [], plan: "BASIC" });
  assert.deepEqual(accessNow(trying, later), { tools: ["shop"], plan: "FREE" });
});

test("old free days never change what a paying business or another tool has", () => {
  assert.deepEqual(accessNow({ ...trying, tools: [], plan: "PRO" }, now), { tools: [], plan: "PRO" });
  assert.deepEqual(accessNow({ ...trying, tools: ["books"], plan: "STARTER" }, now), { tools: ["books"], plan: "STARTER" });
  assert.equal(onTrial({ ...trying, trialPlan: null }, now), false);
});

test("only an approved free shop, and only once", () => {
  assert.ok(mayTry(shop));
  assert.equal(mayTry(trying), false);
  assert.ok(mayUpgrade(trying));
  for (const no of [{ marketStatus: "WAITING" }, { marketStatus: "HIDDEN" }, { practiceFilledAt: now }, { tools: [] }, { tools: ["shop", "books"] }]) assert.equal(mayUpgrade({ ...shop, ...no }), false, JSON.stringify(no));
  assert.ok(isTryPlan("STARTER"));
  for (const no of ["PRO", "FREE", "", null]) assert.equal(isTryPlan(no), false);
});
