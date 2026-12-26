import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { SessionPayload } from "./auth";
import { notifyStaff } from "./notifications";
import { reverseSaleJournalEntry, reverseExpenseJournalEntry } from "./ledger";
import { reverseRewardsForSale } from "./rewards";
import { requireCurrentBusinessId } from "./tenantContext";
import { memoHolder, syncItemStatusAfterMemo, syncMemoStatus } from "./memoSales";
import { settlePiece } from "./marketStock";
import { recordMovement } from "./stockMovements";
import { putBackAtBooth } from "./booths";

export type DeletableEntityType = "STAFF" | "INVENTORY" | "SALE" | "CUSTOMER" | "EXPENSE" | "BROKER" | "BRAND";

/**
 * Every entity type notifies and can be reviewed by Admin as well as Owner —
 * Admin has full visibility into whatever any staff member updates or
 * deletes, not just a narrow subset. Kept as its own named set (rather than
 * just "always true") so a future entity type can still be made Owner-only
 * deliberately, and to mirror ADMIN_DIRECT_ENTITY_TYPES in editRequests.ts.
 */
export const ADMIN_DIRECT_ENTITY_TYPES = new Set<DeletableEntityType>([
  "STAFF",
  "INVENTORY",
  "SALE",
  "CUSTOMER",
  "EXPENSE",
  "BROKER",
  "BRAND",
]);

async function notifyReviewers(entityType: DeletableEntityType, title: string, body: string, link: string) {
  const roles = ADMIN_DIRECT_ENTITY_TYPES.has(entityType) ? (["OWNER", "ADMIN"] as const) : (["OWNER"] as const);
  const reviewers = await db.staff.findMany({ where: { role: { in: [...roles] }, active: true } });
  await Promise.all(reviewers.map((r) => notifyStaff(r.id, "SYSTEM", title, body, link)));
}

/**
 * Staff are never hard-deleted from the database — their historical sales,
 * attendance, tasks, and expenses all reference them, and erasing the row
 * would either break that history or require deleting it too. "Permanently
 * delete" here means: wipe every personal/login detail, free up the email,
 * and hide them from every staff list — while the (now-anonymous) row stays
 * just long enough to keep old records attributable.
 */
async function performStaffDeletion(entityId: string) {
  const staff = await db.staff.findUniqueOrThrow({ where: { id: entityId } });
  if (staff.deletedAt) return; // already deleted
  await db.staff.update({
    where: { id: entityId },
    data: {
      name: "[Deleted staff]",
      email: `deleted-${entityId}@deleted.invalid`,
      phone: null,
      passwordHash: "deleted",
      active: false,
      deletedAt: new Date(),
      nic: null,
      dateOfBirth: null,
      address: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      bankName: null,
      bankAccountNumber: null,
      bankBranch: null,
      baseSalary: null,
      documents: [],
    },
  });
}

/** Refuses to delete an item that still has sale, memo, or repair history — that's real business data, never silently cascaded away — or an open GRL certification request. */
async function performInventoryDeletion(entityId: string) {
  const [saleItemCount, memoItemCount, repairCount, keptForBuyer] = await Promise.all([
    db.saleItem.count({ where: { inventoryItemId: entityId } }),
    db.brokerMemoItem.count({ where: { inventoryItemId: entityId } }),
    db.repairOrder.count({ where: { relatedInventoryItemId: entityId } }),
    db.marketOrder.count({ where: { itemId: entityId, status: { in: ["ACCEPTED", "SENT"] } } }),
  ]);
  if (keptForBuyer > 0) throw new Error("A marketplace buyer has ordered this item, so it can't be deleted. Finish or cancel that order first.");
  if (saleItemCount + memoItemCount + repairCount > 0) {
    throw new Error(
      "This item has sale, memo, or repair history and can't be deleted — change its status instead if it's no longer available.",
    );
  }
  // GRL certification (see the GemLab models in prisma/schema.prisma):
  //  - an OPEN certification request means the stone is on its way to, or
  //    sitting at, the lab — the item record is the only thing tying that
  //    request to this business, so it can't be deleted from under it;
  //  - closed requests (certified / rejected / cancelled) and linked
  //    certificates are only this ERP's copy of the lab's own records, so
  //    they go with the item (links cascade at the database; requests are
  //    removed here, explicitly, because their foreign key deliberately
  //    doesn't cascade). The certificate itself lives on at the lab and can
  //    be linked to another item afterwards.
  const openCertificationRequests = await db.gemLabSubmission.count({
    where: { inventoryItemId: entityId, status: { in: ["REQUESTED", "RECEIVED"] } },
  });
  if (openCertificationRequests > 0) {
    throw new Error(
      "This item has an open lab certification request and can't be deleted — cancel the request (or wait for the lab to finish) first.",
    );
  }
  // Custody history: anything beyond the opening record (a trip to a cutter or
  // lab, a transfer, a consignment) is real history — the item is never
  // hard-deleted then. Its bare opening record goes with it (FK cascade).
  const custodyHistory = await db.stockMovement.count({
    where: { itemId: entityId, type: { notIn: ["OPENING", "CREATED"] } },
  });
  if (custodyHistory > 0) {
    throw new Error(
      "This item has movement history (transfers, cutters, labs or consignment) and can't be deleted — change its status instead if it's no longer available.",
    );
  }
  await db.$transaction([
    db.gemLabSubmission.deleteMany({ where: { inventoryItemId: entityId } }),
    db.inventoryItem.delete({ where: { id: entityId } }),
  ]);
}

/** Voiding a sale restores the stock it sold and removes its ledger entry, then deletes the sale itself (its line items cascade). */
async function performSaleDeletion(entityId: string, session: SessionPayload) {
  const sale = await db.sale.findUniqueOrThrow({ where: { id: entityId }, include: { items: true } });
  await db.$transaction(async (tx) => {
    for (const item of sale.items) {
      if (item.brokerMemoItemId) {
        // Sold off a memo: the pieces never came back to the shop, so voiding
        // the sale puts them back OUT on that memo, not into stock.
        const line = await tx.brokerMemoItem.update({
          where: { id: item.brokerMemoItemId },
          data: { soldQuantity: { decrement: item.quantity } },
          include: { memo: { include: { broker: { select: { name: true } }, customer: { select: { name: true } } } } },
        });
        await syncMemoStatus(tx, line.memoId);
        await syncItemStatusAfterMemo(tx, item.inventoryItemId);
        await recordMovement(tx, {
          itemId: item.inventoryItemId,
          type: "SALE_VOIDED",
          holder: memoHolder(line.memo),
          quantity: item.quantity,
          source: { type: "SALE", id: sale.id, ref: sale.invoiceNumber },
          note: `Back out on memo ${line.memo.memoNumber}`,
          staffId: session.staffId,
        });
        continue;
      }
      const booth = sale.boothId ? await putBackAtBooth(tx, sale.boothId, item.inventoryItemId, item.quantity) : null;
      if (booth) {
        await recordMovement(tx, {
          itemId: item.inventoryItemId,
          type: "SALE_VOIDED",
          holder: { type: "BOOTH", name: booth.name, branchId: booth.branchId },
          quantity: item.quantity,
          source: { type: "SALE", id: sale.id, ref: sale.invoiceNumber },
          note: `Back at the booth ${booth.name}`,
          staffId: session.staffId,
        });
        continue;
      }
      const updated = await tx.inventoryItem.update({
        where: { id: item.inventoryItemId },
        data: { quantity: { increment: item.quantity } },
      });
      // Back in the shop: IN_STOCK again (also for a consigned stone already marked returned to its owner).
      await syncItemStatusAfterMemo(tx, item.inventoryItemId);
      await recordMovement(tx, {
        itemId: item.inventoryItemId,
        type: "SALE_VOIDED",
        holder: { type: "SHOP", branchId: updated.branchId },
        quantity: item.quantity,
        source: { type: "SALE", id: sale.id, ref: sale.invoiceNumber },
        staffId: session.staffId,
      });
    }
    // The invoice of a marketplace order: the order stands, so its piece is kept for that buyer again.
    const ordered = await tx.marketOrder.findFirst({ where: { saleId: entityId }, select: { id: true, itemId: true } });
    if (ordered) {
      await tx.marketOrder.update({ where: { id: ordered.id }, data: { saleId: null, stockTakenAt: null } });
      if (ordered.itemId) await settlePiece(tx as Prisma.TransactionClient, ordered.itemId);
    }
    await tx.ledgerEntry.deleteMany({ where: { saleId: entityId } });
    await reverseSaleJournalEntry(session, entityId, tx);
    await reverseRewardsForSale(entityId, tx);
    await tx.sale.delete({ where: { id: entityId } });
  });
}

/** Refuses to delete a customer with real purchase or repair history — that's business data, never silently cascaded away. */
async function performCustomerDeletion(entityId: string) {
  const [saleCount, repairCount, memoCount] = await Promise.all([
    db.sale.count({ where: { customerId: entityId } }),
    db.repairOrder.count({ where: { customerId: entityId } }),
    db.brokerMemo.count({ where: { customerId: entityId } }),
  ]);
  if (saleCount + repairCount > 0) {
    throw new Error("This customer has sales or repair history and can't be deleted.");
  }
  if (memoCount > 0) {
    throw new Error("This customer has memo history (stones taken on approval) and can't be deleted.");
  }
  await db.$transaction([
    db.customerNote.deleteMany({ where: { customerId: entityId } }),
    db.emailLog.deleteMany({ where: { customerId: entityId } }),
    db.customer.delete({ where: { id: entityId } }),
  ]);
}

/** Refuses to delete an expense created from a Purchase Order payment — PurchaseOrder.amountPaid is a running total that isn't recalculated from its linked expenses, so removing one here would silently overstate how much is still owed. */
async function performExpenseDeletion(entityId: string, session: SessionPayload) {
  const expense = await db.expense.findUniqueOrThrow({ where: { id: entityId } });
  if (expense.purchaseOrderId) {
    throw new Error("This expense was created from a Purchase Order payment and can't be deleted here.");
  }
  await db.$transaction(async (tx) => {
    await tx.ledgerEntry.deleteMany({ where: { expenseId: entityId } });
    await reverseExpenseJournalEntry(session, entityId, tx);
    await tx.expense.delete({ where: { id: entityId } });
  });
}

/** Refuses to delete a broker with any memo history — consignment stock may still be outstanding against them. */
async function performBrokerDeletion(entityId: string) {
  const memoCount = await db.brokerMemo.count({ where: { brokerId: entityId } });
  if (memoCount > 0) {
    throw new Error("This broker has memo history and can't be deleted — mark them inactive instead if they're no longer active.");
  }
  await db.broker.delete({ where: { id: entityId } });
}

/** Refuses to delete a brand that any staff, social post, sale, expense, inventory item, or order is still attributed to — that's real business and compliance history, never silently detached or cascaded away. Deactivate it instead if it's no longer trading. */
async function performBrandDeletion(entityId: string) {
  const brand = await db.brand.findUniqueOrThrow({
    where: { id: entityId },
    include: {
      _count: { select: { staff: true, socialPosts: true, sales: true, expenses: true, inventoryItems: true, orders: true, shopifyShelves: true, marketOrders: true } },
      project: { include: { _count: { select: { tasks: true } } } },
    },
  });
  if (Object.values(brand._count).some((n) => n > 0) || (brand.project?._count.tasks ?? 0) > 0) {
    throw new Error("This brand is still in use (staff, posts, sales, expenses, inventory, orders, its marketplace shop, or project tasks reference it) and can't be deleted — deactivate it instead.");
  }
  // Delete the brand's matching project first (it's now confirmed task-free above) —
  // Project.brandId has no cascade, so it would otherwise block the brand's own delete.
  if (brand.project) {
    await db.project.delete({ where: { id: brand.project.id } });
  }
  await db.brand.delete({ where: { id: entityId } });
}

const PERFORMERS: Record<DeletableEntityType, (id: string, session: SessionPayload) => Promise<void>> = {
  STAFF: performStaffDeletion,
  INVENTORY: performInventoryDeletion,
  SALE: performSaleDeletion,
  CUSTOMER: performCustomerDeletion,
  EXPENSE: performExpenseDeletion,
  BROKER: performBrokerDeletion,
  BRAND: performBrandDeletion,
};

async function assertNoPendingRequest(entityType: DeletableEntityType, entityId: string) {
  const existing = await db.deletionRequest.findFirst({ where: { entityType, entityId, status: "PENDING" } });
  if (existing) throw new Error("A deletion request for this is already pending Owner review.");
}

/**
 * Owner deletes immediately for any entity type. Admin also deletes immediately for a Customer
 * or a Brand — every other entity type still queues for a different Owner to approve.
 */
export async function initiateDeletion(
  session: SessionPayload,
  entityType: DeletableEntityType,
  entityId: string,
  entityLabel: string,
  reason?: string,
): Promise<{ status: "deleted" | "requested" }> {
  await assertNoPendingRequest(entityType, entityId);

  const appliesImmediately =
    session.roles.includes("OWNER") || (session.roles.includes("ADMIN") && ADMIN_DIRECT_ENTITY_TYPES.has(entityType));
  if (appliesImmediately) {
    await PERFORMERS[entityType](entityId, session);
    return { status: "deleted" };
  }

  await db.deletionRequest.create({
    data: { entityType, entityId, entityLabel, reason, requestedById: session.staffId, businessId: await requireCurrentBusinessId() },
  });
  await notifyReviewers(
    entityType,
    "Deletion awaiting approval",
    `${session.name} wants to permanently delete ${entityLabel}`,
    "/deletion-requests",
  );
  return { status: "requested" };
}

/** Lets the person who made a pending deletion request withdraw it themselves, instead of being stuck waiting on an Owner who may never review it. */
export async function cancelDeletionRequest(session: SessionPayload, requestId: string) {
  const request = await db.deletionRequest.findUniqueOrThrow({ where: { id: requestId } });
  if (request.status !== "PENDING") throw new Error("This request has already been reviewed.");
  if (request.requestedById !== session.staffId) throw new Error("You can only cancel your own request.");

  await db.deletionRequest.update({
    where: { id: requestId },
    data: { status: "REJECTED", reviewedById: session.staffId, reviewedAt: new Date() },
  });
}

export async function reviewDeletionRequest(
  session: SessionPayload,
  requestId: string,
  decision: "APPROVED" | "REJECTED",
) {
  const request = await db.deletionRequest.findUniqueOrThrow({ where: { id: requestId } });
  if (request.status !== "PENDING") throw new Error("This request has already been reviewed.");
  if (request.requestedById === session.staffId) {
    throw new Error("You can't approve or reject your own request — ask another Owner to review it.");
  }
  // Admin may review any entity type's deletion requests (ADMIN_DIRECT_ENTITY_TYPES now covers
  // all of them), checked here (not just in the page that lists these) so this can't be reached
  // by guessing a URL.
  const canReview =
    session.roles.includes("OWNER") ||
    (session.roles.includes("ADMIN") && ADMIN_DIRECT_ENTITY_TYPES.has(request.entityType as DeletableEntityType));
  if (!canReview) throw new Error("Forbidden");

  if (decision === "APPROVED") {
    await PERFORMERS[request.entityType as DeletableEntityType](request.entityId, session);
  }
  await db.deletionRequest.update({
    where: { id: requestId },
    data: { status: decision, reviewedById: session.staffId, reviewedAt: new Date() },
  });
  await notifyStaff(
    request.requestedById,
    "SYSTEM",
    decision === "APPROVED" ? "Your deletion was approved" : "Your deletion was rejected",
    `${session.name} ${decision === "APPROVED" ? "approved" : "rejected"} your request to delete ${request.entityLabel}`,
    "/deletion-requests",
  );
}
