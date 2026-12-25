import assert from "node:assert/strict";
import test from "node:test";
import { bankIsOpen, payStage, payoutFrom, plusWorkingDays, shares, typedAccount, typedPercent } from "../marketPayRules";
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

const known = { trusted: true, days: 3 };
const fresh = { trusted: false, days: 3 };
// 8 in the morning in Colombo is 2:30 in UTC. 1 January 2027 is a Friday.
const morning = (n: number) => new Date(Date.UTC(2027, 0, n, 2, 30));

test("working days leave out Saturday and Sunday, and follow the clock of the bank", () => {
  assert.deepEqual(plusWorkingDays(day(1), 1), morning(4));
  assert.deepEqual(plusWorkingDays(day(1), 3), morning(6));
  assert.deepEqual(plusWorkingDays(day(2), 5), morning(8));
  // Friday 20:00 in UTC is Saturday already in Colombo.
  assert.deepEqual(plusWorkingDays(new Date(Date.UTC(2027, 0, 1, 20)), 1), morning(4));
  assert.equal(bankIsOpen(morning(4)), true);
  assert.equal(bankIsOpen(new Date(morning(4).getTime() - 60_000)), false);
  assert.equal(bankIsOpen(new Date(Date.UTC(2027, 0, 4, 10, 30))), false);
  assert.equal(bankIsOpen(morning(3)), false);
});

test("a shop we know is paid a few working days after sending", () => {
  assert.equal(payoutFrom(order, known), null);
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(4) }, known), morning(7));
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(4), receivedAt: day(5), returnDays: 14 }, known), morning(7));
});

test("a new shop waits for the buyer, and for the days for sending it back", () => {
  assert.equal(payoutFrom(order, fresh), null);
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(2) }, fresh), day(32));
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(2), receivedAt: day(5) }, fresh), morning(8));
  assert.deepEqual(payoutFrom({ ...order, sentAt: day(2), receivedAt: day(5), returnDays: 14 }, fresh), day(19));
});

const arrived = { ...order, status: "RECEIVED" as const, sentAt: day(4), receivedAt: day(5) };

test("what is still to be done with the money", () => {
  assert.equal(payStage({ ...order, paidAt: null }, known), "unpaid");
  assert.equal(payStage(order, known, day(300)), "waiting");
  assert.equal(payStage(arrived, known, day(7)), "waiting");
  assert.equal(payStage(arrived, known, day(8)), "due");
  assert.equal(payStage(arrived, fresh, day(8)), "waiting");
  assert.equal(payStage({ ...arrived, bankAskedAt: day(8) }, known, day(9)), "asked");
  assert.equal(payStage({ ...order, status: "CANCELLED" }, known), "refund");
  assert.equal(payStage({ ...order, status: "CANCELLED", refundedAt: day(9) }, known), "refunded");
  assert.equal(payStage({ ...arrived, bankAskedAt: day(8), shopPaidAt: day(9) }, known), "done");
});

test("when the buyer says something is wrong, nothing goes on until it is settled", () => {
  assert.equal(payStage({ ...arrived, problemAt: day(6) }, known, day(90)), "held");
  assert.equal(payStage({ ...arrived, problemAt: day(9), bankAskedAt: day(8) }, known, day(90)), "held");
  assert.equal(payStage({ ...arrived, problemAt: day(12), shopPaidAt: day(9) }, known, day(90)), "held");
  assert.equal(payStage({ ...arrived, problemAt: day(6), problemClosedAt: day(7) }, known, day(90)), "due");
  assert.equal(payStage({ ...arrived, problemAt: day(6), refundedAt: day(8) }, known, day(90)), "refunded");
});

test("a bank account as people type it", () => {
  const typed = (over: Record<string, string> = {}) => {
    const all: Record<string, string> = { holder: " Test  Gems ", bank: "Test Bank", branch: "Colombo 3", number: "0012 3456-789", abroad: "no", swift: "", ...over };
    return typedAccount((name) => all[name]);
  };
  assert.deepEqual(typed(), { holder: "Test Gems", bank: "Test Bank", branch: "Colombo 3", number: "00123456789", abroad: false, swift: "" });
  assert.deepEqual(typed({ holder: "A<b>c\nBcc: x" }), { holder: "A b c Bcc: x", bank: "Test Bank", branch: "Colombo 3", number: "00123456789", abroad: false, swift: "" });
  for (const [over, field] of [[{ holder: "" }, "holder"], [{ bank: "" }, "bank"], [{ branch: "" }, "branch"], [{ number: "123" }, "number"], [{ number: "call me 1234" }, "ok"], [{ abroad: "yes" }, "swift"], [{ abroad: "yes", swift: "12" }, "swift"]] as const) {
    const result = typed(over);
    assert.equal("error" in result ? result.field : "ok", field, JSON.stringify(over));
  }
  assert.equal("error" in typed({ abroad: "yes", swift: "bkkbthbk" }), false);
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
  // A complaint is possible after the shop has its money too, but not for ever.
  const sent = { ...o, status: "SENT" as const, paidAt: day(1), sentAt: day(2), shopPaidAt: day(8) };
  assert.equal(buyerMay(sent, "problem", day(50)), true);
  assert.equal(buyerMay(sent, "problem", day(70)), false);
});
