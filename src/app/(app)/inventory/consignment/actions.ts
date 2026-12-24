"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, canViewCost } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { recordMovement } from "@/lib/stockMovements";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { round2, formatMoney } from "@/lib/utils";
import {
  assertNoPendingEdit,
  assertNotFuture,
  CustodyError,
  parseAmount,
  parseDay,
  requireCustodyItem,
  text,
  toActionError,
  type ActionResult,
} from "@/lib/custodyJobs";
import { consignmentOwedForItem } from "@/lib/consignmentIn";
import { piecesOutOnMemo } from "@/lib/memoSales";
import { postConsignmentSupplierPayment } from "@/lib/custodyLedger";

/**
 * Consignment IN — a stone in our shop that belongs to a supplier.
 *
 * Who may do what (checked here, on the server, for every call):
 *  - mark an item as held, change return-by / note, return it to its owner:
 *    canManageInventory, in the item's branch. Like the other custody steps
 *    these record a physical fact and apply immediately (no edit request),
 *    and they wait while the item has an edit pending approval.
 *  - the agreed price and paying the supplier are money: canViewCost only. An
 *    agreed price sent by anyone else is ignored, not saved.
 */

function refresh(itemId: string) {
  revalidatePath(`/inventory/${itemId}`);
  revalidatePath("/inventory");
  revalidatePath("/inventory/where");
  revalidatePath("/dashboard");
}

export async function markConsignmentIn(itemId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to record stock held on consignment." };
  try {
    const item = await requireCustodyItem(session, itemId);
    if (item.status !== "IN_STOCK") throw new CustodyError("Only a stone that is in stock can be marked as held on consignment.");
    await assertNoPendingEdit(item.id);

    const [existing, saleLines, memoLines, recutJobs] = await Promise.all([
      db.consignmentIn.findUnique({ where: { itemId: item.id }, select: { id: true } }),
      db.saleItem.count({ where: { inventoryItemId: item.id } }),
      db.brokerMemoItem.count({ where: { inventoryItemId: item.id } }),
      db.recutJob.count({ where: { itemId: item.id, status: { not: "CANCELLED" } } }),
    ]);
    if (existing) throw new CustodyError("This item is already recorded as held on consignment.");
    if (saleLines + memoLines + recutJobs > 0) {
      throw new CustodyError(
        "This item already has sales, memo or recutting history as your own stock, so it can't be switched to consignment. Add the supplier's stone as a new item instead.",
      );
    }

    const supplierId = text(formData.get("supplierId"));
    const supplier = supplierId ? await db.supplier.findFirst({ where: { id: supplierId } }) : null;
    if (!supplier) throw new CustodyError("Choose the supplier who owns this stone. Add them under Purchasing if they aren't listed.");
    const receivedAt = parseDay(formData.get("receivedAt"), "date received", { required: true })!;
    assertNotFuture(receivedAt, "date received");
    const returnBy = parseDay(formData.get("returnBy"), "return-by date");
    if (returnBy && returnBy.getTime() < receivedAt.getTime() - 86_400_000) {
      throw new CustodyError("The return-by date can't be before the date received.");
    }
    // Money: only cost roles may set the agreed price. From anyone else the field is ignored.
    const agreedPrice = canViewCost(session.roles) ? parseAmount(formData.get("agreedPrice"), "agreed price") : null;
    const note = text(formData.get("note"));
    const businessId = await requireCurrentBusinessId();

    await db.$transaction(async (tx) => {
      const still = await tx.inventoryItem.updateMany({
        where: { id: item.id, status: "IN_STOCK" },
        // updatedAt is always written so the guard counts the row even when there is no price to set.
        data: { updatedAt: new Date(), ...(agreedPrice !== null ? { costPrice: round2(agreedPrice) } : {}) },
      });
      if (still.count !== 1) throw new CustodyError("This stone was just sold or moved by someone else — refresh and check where it is.");
      const row = await tx.consignmentIn.create({
        data: {
          businessId,
          itemId: item.id,
          supplierId: supplier.id,
          receivedAt,
          agreedPrice: agreedPrice !== null ? round2(agreedPrice) : null,
          returnBy,
          note,
          createdById: session.staffId,
        },
      });
      await recordMovement(tx, {
        itemId: item.id,
        type: "CONSIGNED_IN",
        occurredAt: receivedAt,
        holder: { type: "SHOP", branchId: item.branchId },
        quantity: item.quantity,
        amount: agreedPrice !== null ? round2(agreedPrice * item.quantity) : undefined,
        amountIsCost: true,
        source: { type: "CONSIGNMENT_IN", id: row.id, ref: supplier.name },
        note: `Held on consignment from ${supplier.name}${note ? ` — ${note}` : ""}`,
        staffId: session.staffId,
      });
    });

    await logActivity(session, {
      action: "CREATE",
      entityType: "CONSIGNMENT_IN",
      entityId: item.id,
      entityLabel: item.sku,
      summary: `Recorded ${item.sku} as held on consignment from ${supplier.name}`,
    });
    refresh(item.id);
    return {
      ok: true,
      message:
        agreedPrice !== null
          ? `${item.sku} is now held for ${supplier.name}. It can be sold, and stays out of your own stock value.`
          : `${item.sku} is now held for ${supplier.name}. It can't be sold until the Owner, an Admin or the Accountant enters the agreed price.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

async function requireHeld(session: Awaited<ReturnType<typeof requireSessionOrRedirect>>, itemId: string) {
  const item = await requireCustodyItem(session, itemId);
  const held = await db.consignmentIn.findUnique({ where: { itemId: item.id }, include: { supplier: { select: { id: true, name: true } } } });
  if (!held) throw new CustodyError("This item isn't recorded as held on consignment.");
  return { item, held };
}

/** Return-by date and note: canManageInventory. Agreed price: canViewCost only (ignored from anyone else). */
export async function updateConsignmentIn(itemId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  const manage = canManageInventory(session.roles);
  const cost = canViewCost(session.roles);
  if (!manage && !cost) return { error: "You don't have permission to change consignment terms." };
  try {
    const { item, held } = await requireHeld(session, itemId);
    if (held.returnedAt) throw new CustodyError("This stone has already gone back to its owner.");
    await assertNoPendingEdit(item.id);

    const returnBy = parseDay(formData.get("returnBy"), "return-by date");
    const note = text(formData.get("note"));
    const priceField = formData.get("agreedPrice");
    const agreedPrice = cost && priceField !== null && String(priceField).trim() !== "" ? round2(parseAmount(priceField, "agreed price")!) : held.agreedPrice;
    const priceChanged = agreedPrice !== held.agreedPrice;

    await db.$transaction(async (tx) => {
      await tx.consignmentIn.update({ where: { id: held.id }, data: { returnBy, note, agreedPrice } });
      if (priceChanged && agreedPrice !== null) {
        // The agreed price IS this stone's cost of sale, so every report that reads the item's cost shows it.
        await tx.inventoryItem.update({ where: { id: item.id }, data: { costPrice: agreedPrice } });
        await recordMovement(tx, {
          itemId: item.id,
          type: "ADJUSTMENT",
          holder: { type: "SHOP", branchId: item.branchId },
          amount: agreedPrice,
          amountIsCost: true,
          source: { type: "CONSIGNMENT_IN", id: held.id, ref: held.supplier.name },
          note: `Agreed price with ${held.supplier.name} ${held.agreedPrice === null ? "entered" : "changed"}`,
          staffId: session.staffId,
        });
      }
    });
    await logActivity(session, {
      action: "UPDATE",
      entityType: "CONSIGNMENT_IN",
      entityId: item.id,
      entityLabel: item.sku,
      summary: `Changed consignment terms for ${item.sku} (${held.supplier.name})${priceChanged ? " — agreed price" : ""}`,
    });
    refresh(item.id);
    return { ok: true, message: priceChanged ? "Saved. The agreed price is now this stone's cost of sale." : "Saved." };
  } catch (err) {
    return toActionError(err);
  }
}

/** The unsold pieces go back to the supplier: out of stock for good, with a movement — the item and its history stay. */
export async function returnConsignmentToOwner(itemId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to return consigned stock." };
  try {
    const { item, held } = await requireHeld(session, itemId);
    if (held.returnedAt) throw new CustodyError("This stone has already gone back to its owner.");
    if (item.status !== "IN_STOCK" || item.quantity < 1) {
      throw new CustodyError("Only a stone that is in the shop can be handed back. Bring it back from the lab, memo or other branch first.");
    }
    await assertNoPendingEdit(item.id);
    const returnedAt = parseDay(formData.get("returnedAt"), "date returned", { required: true })!;
    assertNotFuture(returnedAt, "date returned");
    if (returnedAt.getTime() < held.receivedAt.getTime() - 86_400_000) throw new CustodyError("The date returned can't be before the date it was received.");
    const note = text(formData.get("note"));

    await db.$transaction(async (tx) => {
      if ((await piecesOutOnMemo(tx, item.id)) > 0) {
        throw new CustodyError("Some pieces of this stock number are still out on a memo. Record them as returned or sold first.");
      }
      const moved = await tx.inventoryItem.updateMany({
        where: { id: item.id, status: "IN_STOCK", quantity: item.quantity },
        data: { status: "RETURNED_TO_OWNER", quantity: 0 },
      });
      if (moved.count !== 1) throw new CustodyError("This stone was just sold or moved by someone else — refresh and check where it is.");
      await tx.consignmentIn.update({ where: { id: held.id }, data: { returnedAt, returnedQuantity: item.quantity, returnNote: note } });
      await recordMovement(tx, {
        itemId: item.id,
        type: "RETURNED_TO_OWNER",
        occurredAt: returnedAt,
        holder: { type: "SUPPLIER", name: held.supplier.name, supplierId: held.supplier.id },
        quantity: item.quantity,
        source: { type: "CONSIGNMENT_IN", id: held.id, ref: held.supplier.name },
        note,
        staffId: session.staffId,
      });
    });
    await logActivity(session, {
      action: "UPDATE",
      entityType: "CONSIGNMENT_IN",
      entityId: item.id,
      entityLabel: item.sku,
      summary: `Returned ${item.sku} to its owner ${held.supplier.name}`,
    });
    refresh(item.id);
    return { ok: true, message: `${item.sku} is recorded as returned to ${held.supplier.name}. It is out of stock; its history stays.` };
  } catch (err) {
    return toActionError(err);
  }
}

/** Pays the supplier (in full or in part) for consigned pieces we sold. Money: canViewCost only. */
export async function payConsignmentSupplier(itemId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canViewCost(session.roles)) return { error: "You don't have permission to record supplier payments." };
  try {
    const { item, held } = await requireHeld(session, itemId);
    const amount = round2(parseAmount(formData.get("amount"), "amount") ?? 0);
    if (amount <= 0) throw new CustodyError("Enter the amount paid.");
    const paidAt = parseDay(formData.get("paidAt"), "date paid", { required: true })!;
    assertNotFuture(paidAt, "date paid");

    await db.$transaction(async (tx) => {
      const fresh = await tx.consignmentIn.findUniqueOrThrow({ where: { id: held.id }, select: { paidAmount: true } });
      const stillOwed = round2((await consignmentOwedForItem(tx, item.id)) - fresh.paidAmount);
      if (stillOwed <= 0) throw new CustodyError("Nothing is owed to the supplier for this stone right now.");
      if (amount > stillOwed + 0.005) throw new CustodyError(`That's more than is owed (${formatMoney(stillOwed, session.currency)}).`);
      // Guarded on the amount we just read: two people paying at once can't both go through.
      const paid = await tx.consignmentIn.updateMany({
        where: { id: held.id, paidAmount: fresh.paidAmount },
        data: { paidAmount: round2(fresh.paidAmount + amount), lastPaidAt: paidAt },
      });
      if (paid.count !== 1) throw new CustodyError("Someone else just recorded a payment for this stone — refresh and check what is still owed.");
      await postConsignmentSupplierPayment(session, { sku: item.sku, supplierName: held.supplier.name, amount, date: paidAt, branchId: item.branchId }, tx);
    });
    await logActivity(session, {
      action: "UPDATE",
      entityType: "CONSIGNMENT_IN",
      entityId: item.id,
      entityLabel: item.sku,
      summary: `Paid ${held.supplier.name} for consigned stone ${item.sku}`,
    });
    refresh(item.id);
    revalidatePath("/accounting/statements");
    return { ok: true, message: `Payment to ${held.supplier.name} recorded.` };
  } catch (err) {
    return toActionError(err);
  }
}
