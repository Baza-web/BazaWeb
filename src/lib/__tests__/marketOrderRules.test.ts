import assert from "node:assert/strict";
import { test } from "node:test";
import { buyerMay, isOver, lapsed, mayWrite, sellerMay, shopSeesAddress, stateWords, typedMoney, type OrderState } from "../marketOrderRules";

const now = new Date("2026-12-26T10:00:00Z");
const later = new Date("2026-12-28T10:00:00Z");
const order = (status: OrderState["status"], more: Partial<OrderState> = {}): OrderState => ({ status, answerBy: later, buyerSaysPaidAt: null, paidAt: null, ...more });
const SELLER = ["accept", "counter", "decline", "paid", "sent", "cancel"] as const;
const BUYER = ["agree", "cancel", "says-paid", "arrived"] as const;
const seller = (o: OrderState) => SELLER.filter((m) => sellerMay(o, m, now));
const buyer = (o: OrderState) => BUYER.filter((m) => buyerMay(o, m, now));

test("each side can only do what is its turn", () => {
  assert.deepEqual([seller(order("ASKED")), buyer(order("ASKED"))], [["accept", "counter", "decline"], ["cancel"]]);
  assert.deepEqual([seller(order("COUNTERED")), buyer(order("COUNTERED"))], [["decline"], ["agree", "cancel"]]);
  assert.deepEqual([seller(order("ACCEPTED")), buyer(order("ACCEPTED"))], [["paid", "sent", "cancel"], ["cancel", "says-paid"]]);
  assert.deepEqual([seller(order("SENT")), buyer(order("SENT"))], [["paid"], ["says-paid", "arrived"]]);
  for (const s of ["RECEIVED", "DECLINED", "CANCELLED"] as const) assert.deepEqual([seller(order(s)), buyer(order(s))], [[], []], s);
});

test("after money has moved a buyer can't just cancel", () => {
  assert.deepEqual(buyer(order("ACCEPTED", { buyerSaysPaidAt: now })), []);
  assert.deepEqual(buyer(order("ACCEPTED", { paidAt: now })), []);
  assert.deepEqual(seller(order("ACCEPTED", { paidAt: now })), ["sent", "cancel"]);
});

test("a question nobody answered in time is closed for both, an agreement never lapses", () => {
  for (const s of ["ASKED", "COUNTERED"] as const) {
    const o = order(s, { answerBy: now });
    assert.ok(lapsed(o, now) && isOver(o, now) && !mayWrite(o, now));
    assert.deepEqual([seller(o), buyer(o)], [[], []]);
    assert.match(stateWords({ ...o, isOffer: true }, "BUYER", now).title, /No answer/);
  }
  assert.equal(lapsed(order("ACCEPTED", { answerBy: new Date(0) }), now), false);
});

test("the shop sees phone and address only while there is an agreement", () => {
  assert.equal(shopSeesAddress({ status: "ASKED", acceptedAt: null }), false);
  assert.equal(shopSeesAddress({ status: "COUNTERED", acceptedAt: null }), false);
  assert.equal(shopSeesAddress({ status: "ACCEPTED", acceptedAt: now }), true);
  assert.equal(shopSeesAddress({ status: "RECEIVED", acceptedAt: now }), true);
  assert.equal(shopSeesAddress({ status: "CANCELLED", acceptedAt: now }), false);
});

test("money as people type it", () => {
  for (const [typed, n] of [["950", 950], [" 1,200 ", 1200], ["1 200.50", 1200.5], ["1,234,567", 1234567], ["12,5", 12.5], ["0", 0]] as const) assert.equal(typedMoney(typed), n, typed);
  for (const typed of ["", "abc", "-5", "1e5", "1.234", "9999999999", "12.5.1"]) assert.equal(typedMoney(typed), null, typed);
});
