import assert from "node:assert/strict";
import test from "node:test";
import { payStage, payoutFrom, shares, typedPercent } from "../marketPayRules";
import { buyerMay, sellerMay } from "../marketOrderRules";

const terms = { commission: 3, cardRate: 5.5 };

test("the commission is taken from the price only, the card part from everything", () => {
  assert.deepEqual(shares(1000, { amount: 1000, deliveryCost: null }, terms, "USD"), { commission: 30, cardCost: 55, shopShare: 915 });
  // 50 for delivery: no commission on it.
  assert.deepEqual(shares(1050, { amount: 1000, deliveryCost: 50 }, terms, "USD"), { commission: 30, cardCost: 57.75, shopShare: 962.25 });
});

test("the parts always add up to what was paid, also in the store's own currency", () => {
  for (const paid of [100.01, 333.33, 299999.99, 7]) {
    const s = shares(paid, { amount: 3, deliveryCost: 1 }, { commission: 4.75, cardRate: 5.25 }, "LKR");
    assert.ok(Math.abs(s.commission + s.cardCost + s.shopShare - paid) < 0.005, String(paid));
  }
});

test("the owner's own shop keeps everything, and nothing is divided by nothing", () => {
  assert.equal(shares(500, { amount: 5, deliveryCost: 0 }, { commission: 0, cardRate: 0 }, "LKR").shopShare, 500);
  assert.deepEqual(shares(0, { amount: 0, deliveryCost: 0 }, terms, "USD"), { commission: 0, cardCost: 0, shopShare: 0 });
});

test("percentages as people type them", () => {
  assert.equal(typedPercent("3"), 3);
  assert.equal(typedPercent(" 5,5 % "), 5.5);
  assert.equal(typedPercent("0"), 0);
  for (const wrong of ["", "-1", "31", "abc", "3.123", "1e1", "300"]) assert.equal(typedPercent(wrong), null, wrong);
});

const day = (n: number) => new Date(Date.UTC(2027, 0, n));
const order = { status: "ACCEPTED" as const, paidAt: day(1), refundedAt: null, shopPaidAt: null, sentAt: null, receivedAt: null, returnDays: 0 };

test("a shop is paid after the piece has arrived and the days for sending it back are over", () => {
  assert.equal(payoutFrom(order), null);
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(2) }), day(32));
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(2), receivedAt: day(5) }), day(8));
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(2), receivedAt: day(5), returnDays: 14 }), day(19));
});

test("what is still to be done with the money", () => {
  assert.equal(payStage({ ...order, paidAt: null }), "unpaid");
  assert.equal(payStage(order, day(300)), "waiting");
  assert.equal(payStage({ ...order, status: "RECEIVED", receivedAt: day(5) }, day(7)), "waiting");
  assert.equal(payStage({ ...order, status: "RECEIVED", receivedAt: day(5) }, day(8)), "due");
  assert.equal(payStage({ ...order, status: "CANCELLED" }), "refund");
  assert.equal(payStage({ ...order, status: "CANCELLED", refundedAt: day(9) }), "refunded");
  assert.equal(payStage({ ...order, status: "RECEIVED", shopPaidAt: day(9) }), "done");
});

test("when the buyer says something is wrong, the shop isn't paid until it is settled", () => {
  const arrived = { ...order, status: "RECEIVED" as const, receivedAt: day(5) };
  assert.equal(payStage({ ...arrived, problemAt: day(6) }, day(90)), "held");
  assert.equal(payStage({ ...arrived, problemAt: day(6), problemClosedAt: day(7) }, day(90)), "due");
  assert.equal(payStage({ ...arrived, problemAt: day(6), refundedAt: day(8) }, day(90)), "refunded");
});

test("money at our checkout is never marked by hand, and nothing is sent before it is there", () => {
  const o = { status: "ACCEPTED" as const, answerBy: day(400), itemId: "x", buyerSaysPaidAt: null, paidAt: null, throughUs: true, payOrderName: null } as unknown as Parameters<typeof sellerMay>[0];
  assert.equal(sellerMay(o, "paid"), false);
  assert.equal(sellerMay(o, "sent"), false);
  assert.equal(sellerMay({ ...o, paidAt: day(1) }, "sent"), true);
  assert.equal(buyerMay(o, "says-paid"), false);
  assert.equal(buyerMay(o, "pay"), true);
  assert.equal(buyerMay({ ...o, payOrderName: "#1" }, "pay"), false);
  assert.equal(buyerMay({ ...o, payOrderName: "#1" }, "cancel"), false);
  assert.equal(buyerMay({ ...o, throughUs: false }, "pay"), false);
  assert.equal(sellerMay({ ...o, throughUs: false }, "paid"), true);
});
