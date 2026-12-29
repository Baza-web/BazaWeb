import { test } from "node:test";
import assert from "node:assert/strict";
import { amountInBox, nextAccountCode, planOpening, typedAmount, type TypedRow } from "../openingBalances";

const ACCOUNTS = [
  { id: "cash", name: "Cash" },
  { id: "bank", name: "Bank" },
  { id: "payable", name: "GB Payables" },
  { id: "capital", name: "Stated Capital" },
];
const rows = (typed: Record<string, Partial<TypedRow>>) => new Map(Object.entries(typed).map(([id, r]) => [id, { debit: "", credit: "", ...r }]));

test("amounts are read with or without commas, and nothing else", () => {
  assert.equal(typedAmount("1,250,000.50"), 1250000.5);
  assert.equal(typedAmount(" 300 "), 300);
  assert.equal(typedAmount(""), 0);
  assert.equal(typedAmount("-5"), null);
  assert.equal(typedAmount("12.345"), null);
  assert.equal(typedAmount("abc"), null);
  assert.equal(amountInBox(1250000.5), "1,250,000.50");
  assert.equal(amountInBox(0), "");
});

test("a list that balances is posted as it is", () => {
  const plan = planOpening(ACCOUNTS, new Map(), rows({ cash: { debit: "100" }, bank: { debit: "900.10" }, payable: { credit: "400.10" }, capital: { credit: "600" } }), "capital");
  assert.ok("lines" in plan);
  assert.equal(plan.difference, 0);
  assert.deepEqual(plan.lines, [
    { accountId: "cash", debit: 100, credit: 0 },
    { accountId: "bank", debit: 900.1, credit: 0 },
    { accountId: "payable", debit: 0, credit: 400.1 },
    { accountId: "capital", debit: 0, credit: 600 },
  ]);
});

test("what the two columns differ by goes to the balancing account", () => {
  const plan = planOpening(ACCOUNTS, new Map(), rows({ cash: { debit: "1000" }, payable: { credit: "300" }, capital: { credit: "500" } }), "capital");
  assert.ok("lines" in plan);
  assert.equal(plan.difference, 200);
  assert.deepEqual(plan.lines.at(-1), { accountId: "capital", debit: 0, credit: 700 });
  const debit = plan.lines.reduce((s, l) => s + l.debit, 0);
  const credit = plan.lines.reduce((s, l) => s + l.credit, 0);
  assert.equal(debit, credit);
});

test("saving again posts only what changed, and nothing when nothing did", () => {
  const posted = new Map([["cash", 1000], ["payable", -300], ["capital", -700]]);
  const same = planOpening(ACCOUNTS, posted, rows({ cash: { debit: "1,000.00" }, payable: { credit: "300" }, capital: { credit: "700" } }), "capital");
  assert.ok("lines" in same);
  assert.deepEqual(same.lines, []);

  const more = planOpening(ACCOUNTS, posted, rows({ cash: { debit: "1000" }, bank: { debit: "250" }, payable: { credit: "550" }, capital: { credit: "700" } }), "capital");
  assert.ok("lines" in more);
  assert.deepEqual(more.lines, [
    { accountId: "bank", debit: 250, credit: 0 },
    { accountId: "payable", debit: 0, credit: 250 },
  ]);

  // A balance that moves to the other side is one line for the whole way.
  const turned = planOpening(ACCOUNTS, posted, rows({ cash: { debit: "1000" }, payable: { debit: "100" }, capital: { credit: "1100" } }), "capital");
  assert.ok("lines" in turned);
  assert.deepEqual(turned.lines, [
    { accountId: "payable", debit: 400, credit: 0 },
    { accountId: "capital", debit: 0, credit: 400 },
  ]);
});

test("a row with both sides, or with something that is not a number, is named", () => {
  const both = planOpening(ACCOUNTS, new Map(), rows({ cash: { debit: "5", credit: "5" } }), "capital");
  assert.deepEqual(both, { error: "Cash has a debit and a credit. Keep one and empty the other.", field: "c:cash" });
  const word = planOpening(ACCOUNTS, new Map(), rows({ bank: { debit: "ten" } }), "capital");
  assert.ok("error" in word);
  assert.equal(word.field, "d:bank");
  const nowhere = planOpening(ACCOUNTS, new Map(), rows({ cash: { debit: "5" } }), "gone");
  assert.ok("error" in nowhere);
  assert.equal(nowhere.field, "balancing");
});

test("a new account gets the next free number of its kind", () => {
  assert.equal(nextAccountCode("LIABILITY", ["2000", "2100", "2200", "2900", "1000"]), "2910");
  assert.equal(nextAccountCode("EQUITY", ["3000", "3100", "3200", "3300"]), "3310");
  assert.equal(nextAccountCode("ASSET", []), "1000");
  assert.equal(nextAccountCode("LIABILITY", ["2990"]), "2000");
  assert.equal(nextAccountCode("LIABILITY", ["2995", "2000"]), "2001");
});
