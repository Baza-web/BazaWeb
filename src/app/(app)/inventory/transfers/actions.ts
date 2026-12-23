"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, isCompanyWide, branchScope, COMPANY_WIDE_ROLES } from "@/lib/rbac";
import { notifyStaff } from "@/lib/notifications";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { recordMovement } from "@/lib/stockMovements";

const initiateSchema = z.object({
  toBranchId: z.string().min(1),
  notes: z.string().optional(),
});

/** Sends an item IN_TRANSIT — unsellable at either branch (see ItemStatus.IN_TRANSIT) until the destination confirms receipt. */
export async function initiateTransfer(itemId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) throw new Error("Forbidden");

  const item = await db.inventoryItem.findFirst({ where: { id: itemId, ...branchScope(session), status: "IN_STOCK" } });
  if (!item) throw new Error("That item isn't available to transfer (already sold, in repair, or already in transit).");

  const parsed = initiateSchema.parse({
    toBranchId: formData.get("toBranchId"),
    notes: formData.get("notes") || undefined,
  });
  if (parsed.toBranchId === item.branchId) throw new Error("Pick a different branch to send it to.");

  const businessId = await requireCurrentBusinessId();
  await db.$transaction(async (tx) => {
    // Guarded: only succeeds if the item is still IN_STOCK at this exact moment,
    // so two staff can never both send the same item out at once.
    const result = await tx.inventoryItem.updateMany({
      where: { id: itemId, status: "IN_STOCK" },
      data: { status: "IN_TRANSIT" },
    });
    if (result.count !== 1) throw new Error("Someone else just transferred or sold this item.");

    const transfer = await tx.stockTransfer.create({
      data: {
        inventoryItemId: itemId,
        fromBranchId: item.branchId,
        toBranchId: parsed.toBranchId,
        notes: parsed.notes,
        sentById: session.staffId,
        businessId,
      },
    });
    await recordMovement(tx, {
      itemId,
      type: "TRANSFER_SENT",
      holder: { type: "BRANCH_TRANSIT", branchId: parsed.toBranchId },
      quantity: item.quantity,
      source: { type: "STOCK_TRANSFER", id: transfer.id },
      note: parsed.notes,
      staffId: session.staffId,
    });
  });

  const toNotify = await db.staff.findMany({
    where: { active: true, OR: [{ branchId: parsed.toBranchId, role: "MANAGER" }, { role: { in: COMPANY_WIDE_ROLES } }] },
  });
  await Promise.all(
    toNotify
      .filter((s) => s.id !== session.staffId)
      .map((s) =>
        notifyStaff(
          s.id,
          "SYSTEM",
          "Incoming stock transfer",
          `${session.name} sent ${item.name} (${item.sku}) your way — confirm receipt once it arrives.`,
          "/inventory/transfers",
        ),
      ),
  );

  revalidatePath(`/inventory/${itemId}`);
  revalidatePath("/inventory/transfers");
}

export async function receiveTransfer(transferId: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) throw new Error("Forbidden");

  const transfer = await db.stockTransfer.findFirst({
    where: { id: transferId, status: "IN_TRANSIT", ...(isCompanyWide(session.roles) ? {} : { toBranchId: session.branchId ?? "__none__" }) },
    include: { inventoryItem: true },
  });
  if (!transfer) throw new Error("Forbidden");

  await db.$transaction(async (tx) => {
    await tx.inventoryItem.update({
      where: { id: transfer.inventoryItemId },
      data: { branchId: transfer.toBranchId, status: "IN_STOCK" },
    });
    await tx.stockTransfer.update({
      where: { id: transferId },
      data: { status: "RECEIVED", receivedById: session.staffId, receivedAt: new Date() },
    });
    await recordMovement(tx, {
      itemId: transfer.inventoryItemId,
      type: "TRANSFER_RECEIVED",
      holder: { type: "SHOP", branchId: transfer.toBranchId },
      quantity: transfer.inventoryItem.quantity,
      source: { type: "STOCK_TRANSFER", id: transfer.id },
      staffId: session.staffId,
    });
  });

  await notifyStaff(
    transfer.sentById,
    "SYSTEM",
    "Stock transfer received",
    `${session.name} confirmed receipt of ${transfer.inventoryItem.name} (${transfer.inventoryItem.sku}).`,
    `/inventory/${transfer.inventoryItemId}`,
  );

  revalidatePath("/inventory/transfers");
  revalidatePath(`/inventory/${transfer.inventoryItemId}`);
}

/** Reverts the item back to IN_STOCK at its original branch — only while still IN_TRANSIT, so a transfer already received can never be "un-sent". */
export async function cancelTransfer(transferId: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) throw new Error("Forbidden");

  const transfer = await db.stockTransfer.findFirst({
    where: {
      id: transferId,
      status: "IN_TRANSIT",
      ...(isCompanyWide(session.roles) ? {} : { OR: [{ fromBranchId: session.branchId ?? "__none__" }, { sentById: session.staffId }] }),
    },
  });
  if (!transfer) throw new Error("Forbidden");

  await db.$transaction(async (tx) => {
    await tx.inventoryItem.update({ where: { id: transfer.inventoryItemId }, data: { status: "IN_STOCK" } });
    await tx.stockTransfer.update({ where: { id: transferId }, data: { status: "CANCELLED" } });
    await recordMovement(tx, {
      itemId: transfer.inventoryItemId,
      type: "TRANSFER_CANCELLED",
      holder: { type: "SHOP", branchId: transfer.fromBranchId },
      source: { type: "STOCK_TRANSFER", id: transfer.id },
      staffId: session.staffId,
    });
  });

  revalidatePath("/inventory/transfers");
  revalidatePath(`/inventory/${transfer.inventoryItemId}`);
}
