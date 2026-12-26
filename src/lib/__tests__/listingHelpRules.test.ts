import assert from "node:assert/strict";
import { test } from "node:test";
import { giftStones, leftWords, monthOf, nextMonth, nextSource, planStones, stonesLeft, type HelpAccount } from "../listingHelpRules";

const whole: HelpAccount = { tools: [], plan: "STARTER", trying: false, grantedFree: false, practice: false };
const free: HelpAccount = { ...whole, tools: ["shop"], plan: "FREE" };

test("stones that come with a plan", () => {
  assert.deepEqual((["FREE", "STARTER", "BASIC", "PRO"] as const).map((plan) => planStones({ ...whole, plan })), [0, 100, 500, 1400]);
  assert.equal(planStones({ ...whole, plan: "FREE", grantedFree: true }), 1400);
  assert.equal(planStones({ ...whole, trying: true }), 10);
  assert.equal(planStones({ ...whole, grantedFree: true, practice: true }), 10);
  assert.equal(planStones(free), 0);
  assert.equal(planStones({ ...free, tools: ["stock"], plan: "PRO" }), 0);
});

test("three to try, once, and only for a free shop", () => {
  assert.equal(giftStones(free, undefined), 3);
  assert.equal(giftStones(free, ""), 3); // docker-compose passes on an empty line
  assert.equal(giftStones(free, "5"), 5);
  assert.equal(giftStones(free, "0"), 0);
  assert.equal(giftStones(whole, "3"), 0);
  const l = { plan: 0, planUsed: 0, extra: 0, gift: 3, giftUsed: 0 };
  assert.equal(leftWords(l), "3 free stones left to try");
  assert.equal(leftWords({ ...l, giftUsed: 2 }), "1 free stone left to try");
  assert.equal(leftWords({ ...l, giftUsed: 3 }), "No stones left");
  assert.equal(leftWords({ ...l, extra: 100 }), "103 stones left");
  for (const wrong of ["-1", "x", "1.5", "5000"]) assert.equal(giftStones(free, wrong), 0);
});

test("what was paid for is used last", () => {
  const l = { plan: 100, planUsed: 99, extra: 40, gift: 0, giftUsed: 0 };
  assert.equal(nextSource(l), "PLAN");
  assert.equal(nextSource({ ...l, planUsed: 100 }), "EXTRA");
  assert.equal(nextSource({ ...l, planUsed: 100, extra: 0 }), null);
  assert.equal(nextSource({ ...l, plan: 0, planUsed: 0, gift: 3, giftUsed: 2 }), "GIFT");
  assert.equal(stonesLeft({ ...l, planUsed: 300 }), 40); // after a smaller plan, never below none
  assert.equal(leftWords({ ...l, extra: 0 }), "1 of 100 stones left this month");
  assert.equal(leftWords({ ...l, extra: 1, planUsed: 100 }), "1 stone left");
  assert.equal(leftWords({ ...l, extra: 0, planUsed: 100 }), "No stones left");
});

test("months turn at the end of the year", () => {
  assert.equal(monthOf(new Date("2026-12-31T23:59:59Z")), "2026-12");
  assert.equal(nextMonth(new Date("2026-12-31T23:59:59Z")).toISOString(), "2027-01-01T00:00:00.000Z");
});
