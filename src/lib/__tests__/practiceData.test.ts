import assert from "node:assert/strict";
import { test } from "node:test";
import { CURRENCY_CODES, type CurrencyCode } from "../currency";
import { attendanceDays, leaveDays, payrollFigures } from "../payrollMath";
import { practiceData } from "../practiceData";

const make = (now: string, currency: CurrencyCode = "LKR") => {
  let n = 0;
  return practiceData({ businessId: "b", ownerId: "owner", mainBranchId: "main", currency, now: new Date(now), newId: () => `id${n++}`, timeZone: "Asia/Colombo" });
};
const cents = (n: number) => Math.round(n * 100);
const sum = <T>(rows: T[], f: (row: T) => number) => rows.reduce((s, r) => s + cents(f(r)), 0);
/** Pieces of an item a buyer or an agent has on approval: out of the shop, still ours. */
const onApproval = (d: ReturnType<typeof make>, itemId: string) => d.memoItems.filter((l) => l.inventoryItemId === itemId).reduce((n, l) => n + l.quantity! - l.returnedQuantity!, 0);
// A normal day, just after midnight, the first and last day of a month, a Sunday, a leap day, a new year.
const DAYS = ["2026-12-25T07:00:00Z", "2026-12-25T18:40:00Z", "2027-03-01T05:00:00Z", "2027-01-31T12:00:00Z", "2026-12-27T08:00:00Z", "2028-02-29T10:00:00Z", "2026-12-31T19:00:00Z"];

test("the books balance, entry by entry, and agree with the sales, bills and stock", () => {
  for (const [now, currency] of [...DAYS.map((d) => [d, "LKR"] as const), ...CURRENCY_CODES.map((c) => [DAYS[0], c] as const)]) {
    const d = make(now, currency);
    const balance = (code: string) => d.entries.flatMap((e) => e.lines).filter((l) => l.code === code).reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0);
    for (const e of d.entries) {
      assert.equal(sum(e.lines, (l) => l.debit), sum(e.lines, (l) => l.credit), `${e.entryNumber} ${e.description}`);
      assert.ok(e.lines.length >= 2 && e.lines.every((l) => (l.debit > 0) !== (l.credit > 0)), e.description);
    }
    assert.equal(-balance("4000"), sum(d.sales, (s) => s.total));
    assert.equal(balance("1100"), sum(d.sales, (s) => s.total) - sum(d.sales, (s) => s.amountPaid!));
    assert.equal(sum(d.payments, (p) => p.amount), sum(d.sales, (s) => s.amountPaid!));
    assert.equal(new Set(d.entries.filter((e) => e.saleId).map((e) => e.saleId)).size, d.sales.length);
    assert.equal(new Set(d.entries.filter((e) => e.expenseId).map((e) => e.expenseId)).size, d.expenses.length);
    assert.equal(balance("1200"), sum(d.items, (i) => i.costPrice * (i.quantity! + onApproval(d, i.id!))), `stock in the books is the stock in the shop, ${now} ${currency}`);
    assert.ok(balance("1000") > 0, "there is money left");
  }
});

test("stock: what came in, less what was sold, is what is there", () => {
  for (const now of DAYS) {
    const d = make(now);
    const purchased = (sku: string) => d.purchaseOrders.filter((p) => p.status === "RECEIVED").flatMap((p) => d.purchaseItems.filter((i) => i.purchaseOrderId === p.id && i.description.includes(`(${sku})`))).reduce((s, i) => s + i.quantity!, 0);
    for (const item of d.items) {
      const sold = d.saleItems.filter((s) => s.inventoryItemId === item.id).reduce((s, i) => s + i.quantity!, 0);
      const first = d.movements.find((m) => m.itemId === item.id && m.type === "CREATED")!.quantity!;
      assert.ok(first >= 0, `${item.sku} started with ${first}`);
      const out = onApproval(d, item.id!);
      assert.equal(first + purchased(item.sku) - sold - out, item.quantity);
      assert.equal(item.quantity === 0, item.status === "SOLD" || item.status === "CONSIGNMENT");
      assert.equal(item.quantity === 0 && out > 0, item.status === "CONSIGNMENT");
    }
  }
});

test("nothing has happened in the future, and nobody can be reached", () => {
  for (const now of DAYS) {
    const d = make(now);
    const limit = new Date(now);
    const happened = [...d.sales.map((s) => s.createdAt), ...d.payments.map((p) => p.paidAt), ...d.expenses.map((e) => e.date), ...d.entries.map((e) => e.date), ...d.clockIns.flatMap((c) => [c.clockInAt, c.clockOutAt]), ...d.history.map((h) => h.createdAt), ...d.messages.map((m) => m.receivedAt), ...d.drawers.map((x) => x.closedAt), ...d.orders.map((o) => o.createdAt), ...d.repairs.map((r) => r.createdAt), ...d.movements.map((m) => m.occurredAt), ...d.memos.map((m) => m.issuedAt), ...d.boothStones.map((s) => s.takenAt)];
    for (const when of happened) if (when) assert.ok((when as Date) <= limit, `${(when as Date).toISOString()} is after ${now}`);
    for (const p of [...d.customers, ...d.suppliers, ...d.staff, ...d.brokers]) assert.match(p.email!, /@example\.com$/);
    for (const p of [...d.customers, ...d.suppliers, ...d.brokers]) assert.match(p.phone!, /^\+1 202 555 01\d\d$/);
    assert.ok(d.staff.every((s) => s.passwordHash === "!" && s.role !== "OWNER" && s.role !== "ADMIN"));
  }
});

test("there is something to show: a late order, one due today, money owed, low stock, customers slipping away, profit", () => {
  for (const now of DAYS) {
    const d = make(now);
    const at = new Date(now).getTime();
    assert.ok(d.orders.some((o) => o.status === "IN_PRODUCTION" && (o.currentDeadline as Date).getTime() < at));
    assert.ok(d.sales.filter((s) => s.paymentStatus !== "PAID").length >= 4);
    const gold = d.items.filter((i) => i.metalType === "Gold" && i.quantity! > 0);
    assert.ok(gold.length >= 3, "gold pieces in the shop");
    assert.ok(d.items.filter((i) => i.quantity! > 0 && i.quantity! <= i.lowStockAt!).length >= 2);
    const slipping = d.customers.filter((c) => {
      const visits = d.sales.filter((s) => s.customerId === c.id).map((s) => (s.createdAt as Date).getTime());
      return visits.length >= 2 && Math.max(...visits) < at - 90 * 86_400_000;
    });
    assert.ok(slipping.length >= 3, `${now}: ${slipping.length} slipping away`);
    const income = d.sales.reduce((s, x) => s + x.total, 0);
    const cost = d.entries.flatMap((e) => e.lines).filter((l) => l.code.startsWith("5")).reduce((s, l) => s + l.debit, 0);
    assert.ok(income > cost && income < cost * 1.6, `${now}: sold ${income}, cost ${cost}`);
  }
});

test("goods out: one late, one partly back, one with a customer, and a fair with sales of its own", () => {
  for (const now of DAYS) {
    const d = make(now);
    const branchOf = (id: string) => d.items.find((i) => i.id === id)!.branchId;
    assert.ok(d.memos.some((m) => (m.expectedReturnAt as Date).getTime() < new Date(now).getTime()));
    assert.ok(d.memos.some((m) => m.customerId) && d.memos.some((m) => m.status === "PARTIALLY_RETURNED"));
    assert.ok(d.memos.every((m) => !m.brokerId !== !m.customerId));
    assert.ok([...d.memoItems, ...d.boothStones].every((l) => branchOf(l.inventoryItemId) === "main"));
    const statusOf = (s: string) => d.items.filter((i) => i.status === s).map((i) => i.id).sort();
    assert.deepEqual(statusOf("AT_BOOTH"), d.boothStones.filter((s) => s.status === "OUT").map((s) => s.inventoryItemId).sort());
    const soldThere = d.sales.filter((s) => s.boothId === d.booths[0].id).flatMap((s) => d.saleItems.filter((i) => i.saleId === s.id));
    assert.deepEqual(soldThere.map((i) => i.inventoryItemId).sort(), d.boothStones.filter((s) => s.status === "SOLD").map((s) => s.inventoryItemId).sort());
    assert.equal(soldThere.length, 2);
  }
});

test("the same day gives the same shop", () => assert.deepEqual(make(DAYS[0]), make(DAYS[0])));

test("payroll: every day of the period counts, its last one too, and none outside it", () => {
  const [start, end] = [new Date("2026-11-01"), new Date("2026-11-30T23:59:59.999Z")]; // as the payroll page sends them
  const every = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, i + 1, 3, 30)));
  assert.equal(attendanceDays(every, start, end), 30);
  assert.equal(attendanceDays([new Date("2026-12-01T00:00:00Z"), new Date("2026-10-31T23:59:00Z")], start, end), 0);
  assert.equal(payrollFigures(30_000, start, end, 30, 0, 0).netPay, 30_000);
  assert.equal(payrollFigures(30_000, start, end, 25, 2, 500).netPay, 27_500);
  assert.equal(leaveDays([{ startDate: new Date("2026-11-29"), endDate: new Date("2026-12-02") }], start, end), 2);
});
