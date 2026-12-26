import "server-only";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { asCurrency } from "./currency";
import { unscopedDb } from "./db";
import { deletionOrder } from "./deletionOrder";
import { DEFAULT_ACCOUNTS } from "./ledger";
import { practiceData } from "./practiceData";

/**
 * Practice accounts: a business full of made-up records, to show a customer a
 * working tool without showing a real shop. They can be emptied, filled again
 * and deleted with everything in them, which no real business ever can. What
 * makes that safe is Business.practiceFilledAt: it is set when the business is
 * created (src/lib/provisioning.ts), nothing sets it on an existing one, and
 * `lock` below refuses a business without it.
 *
 * It writes to a business the caller isn't signed in to, so it uses unscopedDb:
 * every caller must have passed requirePlatformSuperadmin().
 */
export class NotPracticeError extends Error {}

type Tx = Prisma.TransactionClient;
const ROOM = { timeout: 60_000, maxWait: 10_000 };
const newId = () => `c${crypto.randomBytes(12).toString("hex")}`;

/** The business, held until the transaction ends. Refuses a real one. */
async function lock(tx: Tx, businessId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Business" WHERE "id" = ${businessId} FOR UPDATE`;
  const business = await tx.business.findUnique({ where: { id: businessId }, select: { id: true, currency: true, practiceFilledAt: true } });
  if (!business?.practiceFilledAt) throw new NotPracticeError("That isn't a practice account.");
  return business;
}

/** Everything in it goes, except `keep`: the person who signs in, and the branch they belong to. */
async function empty(tx: Tx, businessId: string, keep?: { staffId: string; branchId: string }) {
  for (const model of deletionOrder(Prisma.dmmf.datamodel.models)) {
    const kept = model === "Staff" ? keep?.staffId : model === "Branch" ? keep?.branchId : undefined;
    const table = Prisma.raw(`"${model}"`);
    await tx.$executeRaw`DELETE FROM ${table} WHERE "businessId" = ${businessId} AND "id" <> ${kept ?? ""}`;
  }
}

/** Empties a practice account and fills it with records up to today. All of it or nothing. */
export async function fillPractice(businessId: string) {
  await unscopedDb.$transaction(async (tx) => {
    const { currency } = await lock(tx, businessId);
    const owner = await tx.staff.findFirst({ where: { businessId, role: "OWNER", active: true, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, branchId: true } });
    if (!owner) throw new NotPracticeError("Nobody can sign in to this practice account any more. Delete it and create a new one.");
    const branch = await tx.branch.findFirstOrThrow({ where: { businessId, ...(owner.branchId ? { id: owner.branchId } : {}) }, orderBy: { createdAt: "asc" }, select: { id: true } });
    await empty(tx, businessId, { staffId: owner.id, branchId: branch.id });

    const now = new Date();
    const d = practiceData({ businessId, ownerId: owner.id, mainBranchId: branch.id, currency: asCurrency(currency), now, newId });
    const accounts = DEFAULT_ACCOUNTS.map((a) => ({ ...a, id: newId(), isSystem: true, businessId }));
    const accountId = new Map(accounts.map((a) => [a.code, a.id]));

    await tx.branch.createMany({ data: d.branches });
    await tx.staff.createMany({ data: d.staff });
    await tx.account.createMany({ data: accounts });
    await tx.customer.createMany({ data: d.customers });
    await tx.supplier.createMany({ data: d.suppliers });
    await tx.inventoryItem.createMany({ data: d.items });
    await tx.booth.createMany({ data: d.booths });
    await tx.boothStone.createMany({ data: d.boothStones });
    await tx.broker.createMany({ data: d.brokers });
    await tx.brokerMemo.createMany({ data: d.memos });
    await tx.brokerMemoItem.createMany({ data: d.memoItems });
    await tx.sale.createMany({ data: d.sales });
    await tx.saleItem.createMany({ data: d.saleItems });
    await tx.salePayment.createMany({ data: d.payments });
    await tx.purchaseOrder.createMany({ data: d.purchaseOrders });
    await tx.purchaseOrderItem.createMany({ data: d.purchaseItems });
    await tx.expense.createMany({ data: d.expenses });
    await tx.ledgerEntry.createMany({ data: d.ledger });
    await tx.journalEntry.createMany({ data: d.entries.map(({ lines: _lines, ...entry }) => entry) });
    await tx.journalLine.createMany({ data: d.entries.flatMap((e) => e.lines.map(({ code, ...line }) => ({ ...line, businessId, journalEntryId: e.id!, accountId: accountId.get(code)! }))) });
    await tx.stockMovement.createMany({ data: d.movements });
    await tx.leaveRequest.createMany({ data: d.leave });
    await tx.leaveEntitlement.createMany({ data: d.entitlements });
    await tx.attendanceLog.createMany({ data: d.clockIns });
    await tx.payrollRun.createMany({ data: d.payroll });
    await tx.rosterShift.createMany({ data: d.roster });
    await tx.order.createMany({ data: d.orders });
    await tx.necklaceName.createMany({ data: d.necklaces });
    await tx.orderStatusHistory.createMany({ data: d.history });
    await tx.repairOrder.createMany({ data: d.repairs });
    await tx.whatsAppInboundOrder.createMany({ data: d.messages });
    await tx.customerNote.createMany({ data: d.notes });
    await tx.task.createMany({ data: d.tasks });
    await tx.budget.createMany({ data: d.budgets });
    await tx.salesTarget.createMany({ data: d.targets });
    await tx.cashDrawerSession.createMany({ data: d.drawers });
    await tx.business.update({ where: { id: businessId }, data: { practiceFilledAt: now, lastInvoiceNumber: d.sales.length, labelTemplatesSeeded: false, accountingLockedThrough: null, accountingLockedByEmail: null, accountingLockedAt: null } });
  }, ROOM);
}

/** Deletes a practice account with everything in it. */
export async function deletePractice(businessId: string) {
  await unscopedDb.$transaction(async (tx) => {
    await lock(tx, businessId);
    await empty(tx, businessId);
    await tx.business.delete({ where: { id: businessId } });
  }, ROOM);
}
