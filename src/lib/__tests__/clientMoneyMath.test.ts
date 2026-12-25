import assert from "node:assert/strict";
import { test } from "node:test";
import { covers, dayValue, dueDay, moneyState, perMonth, readDay, today, whatsappDigits, type Every } from "../clientMoneyMath";

const day = (v: string) => new Date(`${v}T00:00:00Z`);
const terms = (firstDueOn: string, every: Every = "MONTH", endedOn: string | null = null) => ({ every, firstDueOn: day(firstDueOn), endedOn: endedOn ? day(endedOn) : null });

test("due days at the end of a month don't drift", () => {
  const t = terms("2027-01-31");
  assert.deepEqual([0, 1, 2, 3, 12, 13].map((n) => dayValue(dueDay(t, n))), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2028-01-31", "2028-02-29"]);
  assert.deepEqual([1, 4].map((n) => dayValue(dueDay(terms("2028-02-29", "YEAR"), n))), ["2029-02-28", "2032-02-29"]);
});

test("late only from the day after; how many payments behind", () => {
  const t = terms("2027-01-10");
  assert.equal(moneyState(t, 0, day("2027-01-02")).state, "ok");
  assert.equal(moneyState(t, 0, day("2027-01-03")).state, "soon");
  assert.equal(moneyState(t, 0, day("2027-01-10")).state, "soon");
  assert.deepEqual(moneyState(t, 0, day("2027-01-11")), { state: "late", nextDue: day("2027-01-10"), behind: 1 });
  assert.equal(moneyState(t, 0, day("2027-02-10")).behind, 1);
  assert.equal(moneyState(t, 0, day("2027-03-11")).behind, 3);
  assert.equal(moneyState(t, 3, day("2027-03-11")).state, "ok");
  assert.equal(moneyState(terms("2027-01-10", "YEAR"), 0, day("2027-06-01")).behind, 1);
});

test("one time is paid once; ended asks nothing more", () => {
  assert.equal(moneyState(terms("2027-01-10", "ONCE"), 0, day("2028-01-11")).behind, 1);
  assert.deepEqual(moneyState(terms("2027-01-10", "ONCE"), 1, day("2028-01-11")), { state: "paid", nextDue: null, behind: 0 });
  assert.deepEqual(moneyState(terms("2027-01-10", "MONTH", "2027-02-01"), 0, day("2028-01-11")), { state: "ended", nextDue: null, behind: 0 });
});

test("what a payment covers", () => {
  const c = covers(terms("2027-01-31"), 1, 2)!;
  assert.deepEqual([dayValue(c.from), dayValue(c.to)], ["2027-02-28", "2027-04-29"]);
  assert.equal(covers(terms("2027-01-31", "ONCE"), 0, 1), null);
});

test("per month", () => {
  assert.deepEqual([perMonth(120, "YEAR"), perMonth(50, "MONTH"), perMonth(900, "ONCE")], [10, 50, 0]);
});

test("today is the owner's day, not London's; only real days are read", () => {
  assert.equal(dayValue(today(new Date("2027-01-01T18:29:00Z"))), "2027-01-01");
  assert.equal(dayValue(today(new Date("2027-01-01T18:31:00Z"))), "2027-01-02");
  assert.equal(dayValue(readDay("2028-02-29")!), "2028-02-29");
  for (const bad of ["2027-02-29", "2027-13-01", "1999-01-01", "01/02/2027", "", null, 5]) assert.equal(readDay(bad), null, String(bad));
});

test("a WhatsApp number needs its country", () => {
  assert.equal(whatsappDigits("+94 77 123 4567"), "94771234567");
  assert.equal(whatsappDigits("0066 81 234 5678"), "66812345678");
  assert.equal(whatsappDigits("94771234567"), "94771234567");
  for (const bad of ["077 123 4567", "0812345678", "77 123 4567", "+94", "", null]) assert.equal(whatsappDigits(bad), null, String(bad));
});
