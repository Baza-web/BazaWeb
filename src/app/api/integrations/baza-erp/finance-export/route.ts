import { createHash, createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type FinanceRecord = {
  externalRecordId: string;
  recordType: "SALE" | "PAYMENT" | "REFUND" | "EXPENSE" | "STOCK_VALUATION";
  businessUnit: string;
  occurredAt: string;
  currency: "LKR";
  amountMinor: number;
  sourceStatus: string;
  payload: Record<string, unknown>;
};

function toMinor(amount: number) {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Invalid source amount.");
  const minor = Math.round(amount * 100);
  if (!Number.isSafeInteger(minor) || minor > 2_000_000_000) throw new Error("A source amount exceeds the receiver's supported LKR limit.");
  return minor;
}

function buildControlTotals(records: FinanceRecord[]) {
  const totals = new Map<string, { recordType: string; businessUnit: string; currency: string; recordCount: number; totalAmountMinor: number }>();
  for (const record of records) {
    const key = [record.recordType, record.businessUnit, record.currency].join("|");
    const row = totals.get(key) ?? { recordType: record.recordType, businessUnit: record.businessUnit, currency: record.currency, recordCount: 0, totalAmountMinor: 0 };
    row.recordCount += 1;
    row.totalAmountMinor += record.amountMinor;
    totals.set(key, row);
  }
  return Array.from(totals.values()).sort((a, b) => [a.recordType,a.businessUnit,a.currency].join("|").localeCompare([b.recordType,b.businessUnit,b.currency].join("|")));
}

export async function POST(request: NextRequest) {
  let session;
  try { session = await requireSession(); } catch { return NextResponse.json({ error: "Unauthenticated." }, { status: 401 }); }
  if (!canManageAccounting(session.roles)) return NextResponse.json({ error: "Accounting administrator access required." }, { status: 403 });

  const parsed = await request.json().catch(() => null) as { from?: unknown; to?: unknown; includeStockSnapshot?: unknown } | null;
  if (!parsed || typeof parsed.from !== "string" || typeof parsed.to !== "string") return NextResponse.json({ error: "Provide an inclusive from and to date (YYYY-MM-DD)." }, { status: 400 });
  const from = new Date(parsed.from + "T00:00:00.000+05:30");
  const to = new Date(parsed.to + "T23:59:59.999+05:30");
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to || to > new Date()) return NextResponse.json({ error: "Choose a valid date range ending no later than today." }, { status: 400 });
  const includeStockSnapshot = parsed.includeStockSnapshot !== false;
  const receiverUrl = process.env.BAZA_ERP_FINANCE_RECEIVER_URL || "";
  const secret = process.env.BAZA_ERP_SHARED_SECRET || "";
  if (!receiverUrl || secret.length < 32) return NextResponse.json({ error: "Finance delivery is not configured. Set BAZA_ERP_FINANCE_RECEIVER_URL and a 32+ character BAZA_ERP_SHARED_SECRET on the Baza ERP server." }, { status: 503 });
  let receiver: URL;
  try { receiver = new URL(receiverUrl); } catch { return NextResponse.json({ error: "The configured finance receiver URL is invalid." }, { status: 503 }); }
  if (receiver.protocol !== "https:" || receiver.username || receiver.password) return NextResponse.json({ error: "The finance receiver must be a credential-free HTTPS URL." }, { status: 503 });

  try {
    const [sales, payments, expenses, stock, business] = await Promise.all([
      db.sale.findMany({ where: { createdAt: { gte: from, lte: to } }, include: { branch: true, brand: true }, orderBy: { createdAt: "asc" }, take: 1001 }),
      db.salePayment.findMany({ where: { paidAt: { gte: from, lte: to } }, include: { sale: { include: { branch: true, brand: true } } }, orderBy: { paidAt: "asc" }, take: 10001 }),
      db.expense.findMany({ where: { date: { gte: from, lte: to } }, include: { branch: true, brand: true }, orderBy: { date: "asc" }, take: 10001 }),
      includeStockSnapshot ? db.inventoryItem.findMany({ where: { status: { not: "SOLD" } }, include: { branch: true, brand: true }, orderBy: { sku: "asc" }, take: 10001 }) : Promise.resolve([]),
      db.business.findUnique({ where: { id: session.businessId }, select: { id: true, name: true } }),
    ]);
    if (!business) return NextResponse.json({ error: "Current business could not be resolved." }, { status: 403 });
    if ([sales.length, payments.length, expenses.length, stock.length].some(count => count > 1000) || sales.length + payments.length + expenses.length + stock.length > 1000) return NextResponse.json({ error: "Export exceeds the receiver limit of 1,000 records per batch. Narrow the date range or disable the stock snapshot." }, { status: 413 });

    const records: FinanceRecord[] = [];
    for (const sale of sales) records.push({ externalRecordId: "sale:" + sale.id, recordType: "SALE", businessUnit: sale.branch.name, occurredAt: sale.createdAt.toISOString(), currency: "LKR", amountMinor: toMinor(sale.total), sourceStatus: sale.paymentStatus, payload: { invoiceNumber: sale.invoiceNumber, branchId: sale.branchId, branchName: sale.branch.name, brandId: sale.brandId, brandName: sale.brand?.name ?? null, subtotalMinor: toMinor(sale.subtotal), discountMinor: toMinor(sale.discount), taxMinor: toMinor(sale.tax), amountPaidMinor: toMinor(sale.amountPaid), paymentStatus: sale.paymentStatus } });
    for (const payment of payments) records.push({ externalRecordId: "payment:" + payment.id, recordType: "PAYMENT", businessUnit: payment.sale.branch.name, occurredAt: payment.paidAt.toISOString(), currency: "LKR", amountMinor: toMinor(payment.amount), sourceStatus: "RECORDED", payload: { saleId: payment.saleId, invoiceNumber: payment.sale.invoiceNumber, method: payment.method, reference: payment.reference, branchId: payment.sale.branchId, brandId: payment.sale.brandId, brandName: payment.sale.brand?.name ?? null } });
    for (const expense of expenses) records.push({ externalRecordId: "expense:" + expense.id, recordType: "EXPENSE", businessUnit: expense.branch.name, occurredAt: expense.date.toISOString(), currency: "LKR", amountMinor: toMinor(expense.amount), sourceStatus: "RECORDED", payload: { category: expense.category, description: expense.description, branchId: expense.branchId, brandId: expense.brandId, brandName: expense.brand?.name ?? null, purchaseOrderId: expense.purchaseOrderId } });
    const snapshotAt = new Date();
    for (const item of stock) records.push({ externalRecordId: "stock:" + item.id + ":" + snapshotAt.toISOString(), recordType: "STOCK_VALUATION", businessUnit: item.branch.name, occurredAt: snapshotAt.toISOString(), currency: "LKR", amountMinor: toMinor(item.costPrice * item.quantity), sourceStatus: item.status, payload: { sku: item.sku, itemName: item.name, category: item.category, quantity: item.quantity, unitCostMinor: toMinor(item.costPrice), branchId: item.branchId, brandId: item.brandId, brandName: item.brand?.name ?? null, valuationBasis: "quantity × current costPrice", snapshotAt: snapshotAt.toISOString() } });

    const controlTotals = buildControlTotals(records);
    const generatedAt = new Date().toISOString();
    const contentDigest = createHash("sha256").update(JSON.stringify({ businessId: business.id, from: from.toISOString(), to: to.toISOString(), records, controlTotals })).digest("hex");
    const batchId = "baza-" + createHash("sha256").update(business.id + "|" + generatedAt + "|" + contentDigest).digest("hex").slice(0, 48);
    const body = JSON.stringify({ batchId, sourceSystem: "BAZA_ERP", generatedAt, records, controlTotals: controlTotals.map(row => ({ ...row, totalAmountMinor: String(row.totalAmountMinor) })), source: { businessId: business.id, businessName: business.name, periodFrom: from.toISOString(), periodTo: to.toISOString(), stockSnapshotIncluded: includeStockSnapshot, stockSnapshotAt: includeStockSnapshot ? snapshotAt.toISOString() : null, recordLimits: 10000 } });
    if (Buffer.byteLength(body, "utf8") > 950_000) return NextResponse.json({ error: "Export payload is too large for the receiving endpoint. Narrow the date range or disable the stock snapshot." }, { status: 413 });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = "sha256=" + createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
    const response = await fetch(receiver.toString(), { method: "POST", headers: { "content-type": "application/json", "x-baza-timestamp": timestamp, "x-baza-signature": signature }, body, cache: "no-store", signal: AbortSignal.timeout(20000) });
    const result = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) return NextResponse.json({ error: typeof result.error === "string" ? result.error : "Finance receiver rejected the export.", receiverStatus: response.status, batchId, recordCount: records.length, controlTotals }, { status: response.status >= 500 ? 502 : 409 });
    return NextResponse.json({ delivered: true, batchId, recordCount: records.length, controlTotals, receiver: result, period: { from: from.toISOString(), to: to.toISOString() }, stockSnapshotIncluded: includeStockSnapshot });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Finance export failed." }, { status: 500 });
  }
}
