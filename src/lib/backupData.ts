import "server-only";
import { db } from "./db";
import { ROLE_LABELS } from "./rbac";
import type { ExportColumn } from "./xlsxExport";
import { asCurrency } from "./currency";
import { buildExportSheet, buildExportWorkbook } from "./xlsxExport";
import { GEM_DETAIL_FIELDS } from "@/lib/gemDetails";

// Company-wide, unredacted versions of the /api/export/* queries — this is
// an internal disaster-recovery backup, not a user-facing export, so there's
// no branch scoping or role-based field hiding here on purpose.
//
// Every query below takes `businessId` explicitly and filters by it directly,
// rather than relying on the Prisma client's cookie-based tenant scoping
// (src/lib/db.ts) — the backup cron that calls these has no session cookie
// (it's triggered by `curl` + CRON_TOKEN, not a logged-in request), so that
// scoping never kicks in there and an unscoped query would silently mix
// every business's data into one sheet.

async function businessCurrency(businessId: string) {
  const business = await db.business.findUnique({ where: { id: businessId }, select: { currency: true } });
  return asCurrency(business?.currency);
}

export async function buildCustomersBackup(businessId: string) {
  const customers = await db.customer.findMany({
    where: { businessId },
    include: { branch: true, _count: { select: { sales: true } } },
    orderBy: { createdAt: "desc" },
  });
  const columns: ExportColumn<(typeof customers)[number]>[] = [
    { header: "Name", value: (r) => r.name, width: 24 },
    { header: "Phone", value: (r) => r.phone, width: 16 },
    { header: "Email", value: (r) => r.email, width: 24 },
    { header: "Address", value: (r) => r.address, width: 30 },
    { header: "Birthday", value: (r) => r.birthday, format: "date", width: 14 },
    { header: "Anniversary", value: (r) => r.anniversary, format: "date", width: 14 },
    { header: "Branch", value: (r) => r.branch.name, width: 16 },
    { header: "Purchases", value: (r) => r._count.sales, width: 12 },
    { header: "Customer since", value: (r) => r.createdAt, format: "date", width: 14 },
  ];
  return buildExportSheet("Customers", columns, customers, await businessCurrency(businessId), (r) => r.id);
}

export async function buildSalesBackup(businessId: string) {
  const sales = await db.sale.findMany({
    where: { businessId },
    include: { customer: true, branch: true, brand: true },
    orderBy: { createdAt: "desc" },
  });
  const columns: ExportColumn<(typeof sales)[number]>[] = [
    { header: "Invoice", value: (r) => r.invoiceNumber, width: 22 },
    { header: "Date", value: (r) => r.createdAt, format: "datetime", width: 16 },
    { header: "Customer", value: (r) => r.customer?.name ?? "Walk-in", width: 24 },
    { header: "Branch", value: (r) => r.branch.name, width: 16 },
    { header: "Brand", value: (r) => r.brand?.name, width: 16 },
    { header: "Subtotal", value: (r) => r.subtotal, format: "money", width: 14 },
    { header: "Discount", value: (r) => r.discount, format: "money", width: 14 },
    { header: "Tax", value: (r) => r.tax, format: "money", width: 12 },
    { header: "Total", value: (r) => r.total, format: "money", width: 14 },
    { header: "Amount paid", value: (r) => r.amountPaid, format: "money", width: 14 },
    { header: "Payment status", value: (r) => r.paymentStatus, width: 14 },
    { header: "Payment method", value: (r) => r.paymentMethod, width: 14 },
    { header: "Notes", value: (r) => r.notes, width: 30 },
  ];
  return buildExportSheet("Sales", columns, sales, await businessCurrency(businessId), (r) => r.id);
}

export async function buildInventoryBackup(businessId: string) {
  const items = await db.inventoryItem.findMany({
    where: { businessId },
    include: { branch: true, brand: true },
    orderBy: { createdAt: "desc" },
  });
  const columns: ExportColumn<(typeof items)[number]>[] = [
    { header: "SKU", value: (r) => r.sku, width: 16 },
    { header: "Name", value: (r) => r.name, width: 26 },
    { header: "Category", value: (r) => r.category, width: 14 },
    { header: "Branch", value: (r) => r.branch.name, width: 16 },
    { header: "Brand", value: (r) => r.brand?.name, width: 16 },
    { header: "Metal type", value: (r) => r.metalType, width: 14 },
    { header: "Metal purity", value: (r) => r.metalPurity, width: 12 },
    { header: "Gross weight (g)", value: (r) => r.grossWeightG, width: 14 },
    { header: "Net weight (g)", value: (r) => r.netWeightG, width: 14 },
    { header: "Gemstone type", value: (r) => r.gemstoneType, width: 16 },
    { header: "Carat weight", value: (r) => r.caratWeight, width: 12 },
    { header: "Clarity", value: (r) => r.clarity, width: 12 },
    { header: "Cut", value: (r) => r.cut, width: 14 },
    { header: "Certification", value: (r) => r.certification, width: 14 },
    ...GEM_DETAIL_FIELDS.map((f) => ({ header: f.label, value: (r: (typeof items)[number]) => r[f.key], width: 18 })),
    { header: "Cost price", value: (r) => r.costPrice, format: "money", width: 14 },
    { header: "Selling price", value: (r) => r.sellingPrice, format: "money", width: 14 },
    { header: "Quantity", value: (r) => r.quantity, width: 10 },
    { header: "Low stock at", value: (r) => r.lowStockAt, width: 12 },
    { header: "Status", value: (r) => r.status, width: 14 },
  ];
  return buildExportSheet("Inventory", columns, items, await businessCurrency(businessId), (r) => r.id);
}

export async function buildPurchasingBackup(businessId: string) {
  const [suppliers, orders] = await Promise.all([
    db.supplier.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    db.purchaseOrder.findMany({
      where: { businessId },
      include: { supplier: true, branch: true, items: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const supplierColumns: ExportColumn<(typeof suppliers)[number]>[] = [
    { header: "Name", value: (s) => s.name, width: 24 },
    { header: "Contact person", value: (s) => s.contactName, width: 20 },
    { header: "Phone", value: (s) => s.phone, width: 16 },
    { header: "Email", value: (s) => s.email, width: 24 },
    { header: "Address", value: (s) => s.address, width: 30 },
    { header: "Notes", value: (s) => s.notes, width: 30 },
  ];
  const orderColumns: ExportColumn<(typeof orders)[number]>[] = [
    { header: "Order #", value: (o) => o.orderNumber, width: 20 },
    { header: "Supplier", value: (o) => o.supplier.name, width: 22 },
    { header: "Branch", value: (o) => o.branch.name, width: 16 },
    { header: "Order date", value: (o) => o.orderDate, format: "date", width: 14 },
    { header: "Expected date", value: (o) => o.expectedDate, format: "date", width: 14 },
    { header: "Items", value: (o) => o.items.length, width: 10 },
    { header: "Total amount", value: (o) => o.totalAmount, format: "money", width: 14 },
    { header: "Amount paid", value: (o) => o.amountPaid, format: "money", width: 14 },
    { header: "Status", value: (o) => o.status, width: 14 },
    { header: "Notes", value: (o) => o.notes, width: 30 },
  ];
  return buildExportWorkbook([
    { title: "Suppliers", columns: supplierColumns as ExportColumn<unknown>[], rows: suppliers, idOf: (r) => (r as (typeof suppliers)[number]).id },
    { title: "Purchase Orders", columns: orderColumns as ExportColumn<unknown>[], rows: orders, idOf: (r) => (r as (typeof orders)[number]).id },
  ], await businessCurrency(businessId));
}

export async function buildAccountingBackup(businessId: string) {
  const entries = await db.ledgerEntry.findMany({
    where: { businessId },
    include: { branch: true, sale: true, expense: true },
    orderBy: { date: "desc" },
  });
  const columns: ExportColumn<(typeof entries)[number]>[] = [
    { header: "Date", value: (r) => r.date, format: "date", width: 14 },
    { header: "Branch", value: (r) => r.branch.name, width: 16 },
    { header: "Type", value: (r) => r.type, width: 12 },
    { header: "Description", value: (r) => r.description, width: 36 },
    { header: "Amount", value: (r) => r.amount, format: "money", width: 14 },
    { header: "Linked invoice", value: (r) => r.sale?.invoiceNumber, width: 20 },
  ];
  return buildExportSheet("Ledger", columns, entries, await businessCurrency(businessId), (r) => r.id);
}

export async function buildStaffBackup(businessId: string) {
  const staff = await db.staff.findMany({
    where: { businessId, deletedAt: null },
    include: { branch: true, brands: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  const columns: ExportColumn<(typeof staff)[number]>[] = [
    { header: "Name", value: (r) => r.name, width: 24 },
    { header: "Email", value: (r) => r.email, width: 28 },
    { header: "Phone", value: (r) => r.phone, width: 16 },
    { header: "Role", value: (r) => ROLE_LABELS[r.role], width: 16 },
    { header: "Branch", value: (r) => r.branch?.name, width: 16 },
    { header: "Brands", value: (r) => r.brands.map((b) => b.name).join(", "), width: 24 },
    { header: "Active", value: (r) => (r.active ? "Yes" : "No"), width: 10 },
    { header: "Date of joining", value: (r) => r.dateOfJoining, format: "date", width: 14 },
    { header: "NIC", value: (r) => r.nic, width: 16 },
    { header: "Base salary", value: (r) => r.baseSalary, format: "money", width: 14 },
    { header: "Bank", value: (r) => r.bankName, width: 18 },
    { header: "Account number", value: (r) => r.bankAccountNumber, width: 18 },
    { header: "Bank branch", value: (r) => r.bankBranch, width: 16 },
  ];
  return buildExportSheet("Staff", columns, staff, await businessCurrency(businessId), (r) => r.id);
}

export const BACKUP_SHEETS: { name: string; build: (businessId: string) => Promise<Buffer> }[] = [
  { name: "customers", build: buildCustomersBackup },
  { name: "sales", build: buildSalesBackup },
  { name: "inventory", build: buildInventoryBackup },
  { name: "purchasing", build: buildPurchasingBackup },
  { name: "accounting-ledger", build: buildAccountingBackup },
  { name: "staff", build: buildStaffBackup },
];
