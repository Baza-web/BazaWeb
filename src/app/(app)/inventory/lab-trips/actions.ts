"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canManageInventory, canViewCost } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { recordMovement } from "@/lib/stockMovements";
import {
  CustodyError,
  assertNoPendingEdit,
  assertNotFuture,
  isUniqueClash,
  nextLabTripNumber,
  parseAmount,
  parseDay,
  requireCustodyItem,
  text,
  toActionError,
  type ActionResult,
} from "@/lib/custodyJobs";

/**
 * Trips to OUTSIDE labs. Nothing here touches the in-house GemLab / GRL
 * certification flow — that has its own models and actions.
 */

function refresh(itemId: string) {
  revalidatePath(`/inventory/${itemId}`);
  revalidatePath("/inventory");
  revalidatePath("/inventory/where");
  revalidatePath("/inventory/lab-trips");
  revalidatePath("/dashboard");
}

/** Hand a stone to a lab: opens trip LB-00n and makes the stone unsellable until it is back. */
export async function sendToLab(itemId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to send stock to a lab." };
  try {
    const item = await requireCustodyItem(session, itemId);
    if (item.status !== "IN_STOCK") throw new CustodyError("Only a stone that is in stock can be sent to a lab.");
    if (item.quantity !== 1) {
      throw new CustodyError(`Sending to a lab works one piece at a time — this stock number holds ${item.quantity} pieces.`);
    }
    await assertNoPendingEdit(item.id);

    const labId = text(formData.get("labId"));
    const lab = labId ? await db.serviceParty.findFirst({ where: { id: labId, kind: "LAB", active: true } }) : null;
    if (!lab) throw new CustodyError("Choose a lab. Add one under Cutters & labs if the list is empty.");
    const sentAt = parseDay(formData.get("sentAt"), "date sent", { required: true })!;
    assertNotFuture(sentAt, "date sent");
    const expectedReturnAt = parseDay(formData.get("expectedReturnAt"), "expected return date");
    if (expectedReturnAt && expectedReturnAt.getTime() < sentAt.getTime() - 86_400_000) {
      throw new CustodyError("The expected return date can't be before the date sent.");
    }
    const note = text(formData.get("note"));
    const businessId = await requireCurrentBusinessId();

    const create = () =>
      db.$transaction(async (tx) => {
        const moved = await tx.inventoryItem.updateMany({ where: { id: item.id, status: "IN_STOCK", quantity: 1 }, data: { status: "AT_LAB" } });
        if (moved.count !== 1) throw new CustodyError("This stone was just sold or moved by someone else — refresh and check where it is.");
        const trip = await tx.labTrip.create({
          data: { businessId, tripNumber: await nextLabTripNumber(tx), itemId: item.id, labId: lab.id, sentAt, expectedReturnAt, sendNote: note, sentById: session.staffId },
        });
        await recordMovement(tx, {
          itemId: item.id,
          type: "SENT_TO_LAB",
          occurredAt: sentAt,
          holder: { type: "LAB", name: lab.name, servicePartyId: lab.id },
          quantity: 1,
          source: { type: "LAB_TRIP", id: trip.id, ref: trip.tripNumber },
          note,
          staffId: session.staffId,
        });
        return trip;
      });

    let trip;
    try {
      trip = await create();
    } catch (err) {
      if (!isUniqueClash(err)) throw err;
      trip = await create();
    }

    await logActivity(session, {
      action: "CREATE",
      entityType: "LAB_TRIP",
      entityId: trip.id,
      entityLabel: trip.tripNumber,
      summary: `Sent ${item.sku} to lab ${lab.name} (${trip.tripNumber})`,
    });
    refresh(item.id);
    return { ok: true, message: `${trip.tripNumber} opened — ${item.sku} is now at ${lab.name}.` };
  } catch (err) {
    return toActionError(err);
  }
}

async function requireTrip(session: Awaited<ReturnType<typeof requireSessionOrRedirect>>, tripId: string) {
  const trip = await db.labTrip.findFirst({
    where: { id: tripId, item: branchScope(session) },
    include: { item: true, lab: { select: { id: true, name: true } } },
  });
  if (!trip) throw new CustodyError("That lab trip isn't in your branch, or no longer exists.");
  return trip;
}

/** The stone is back from the lab: back in stock, with the certificate number (and, for cost roles, the lab's fee) kept on the trip. */
export async function receiveFromLab(tripId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to receive stock back from a lab." };
  try {
    const trip = await requireTrip(session, tripId);
    if (trip.status !== "OUT") throw new CustodyError(`${trip.tripNumber} is already closed.`);
    const returnedAt = parseDay(formData.get("returnedAt"), "date back", { required: true })!;
    assertNotFuture(returnedAt, "date back");
    if (returnedAt.getTime() < trip.sentAt.getTime() - 86_400_000) throw new CustodyError("The date back can't be before the date the stone was sent.");
    const certificateNumber = text(formData.get("certificateNumber"), 80);
    const note = text(formData.get("note"));
    // Money only from people who may see costs; anyone else's fee field is ignored.
    const fee = canViewCost(session.roles) ? parseAmount(formData.get("fee"), "fee") : null;

    await db.$transaction(async (tx) => {
      const closed = await tx.labTrip.updateMany({
        where: { id: trip.id, status: "OUT" },
        data: {
          status: "RECEIVED",
          returnedAt,
          certificateNumber,
          returnNote: note,
          receivedById: session.staffId,
          ...(fee !== null ? { fee, feeRecordedAt: new Date() } : {}),
        },
      });
      if (closed.count !== 1) throw new CustodyError(`${trip.tripNumber} was just closed by someone else — refresh the page.`);
      await tx.inventoryItem.updateMany({ where: { id: trip.itemId, status: "AT_LAB" }, data: { status: "IN_STOCK" } });
      await recordMovement(tx, {
        itemId: trip.itemId,
        type: "BACK_FROM_LAB",
        occurredAt: returnedAt,
        holder: { type: "SHOP", branchId: trip.item.branchId },
        quantity: 1,
        amount: fee !== null && fee > 0 ? fee : undefined,
        amountIsCost: true,
        source: { type: "LAB_TRIP", id: trip.id, ref: trip.tripNumber },
        note: [certificateNumber ? `Certificate no. ${certificateNumber}` : null, note].filter(Boolean).join(" — ") || null,
        staffId: session.staffId,
      });
    });

    await logActivity(session, {
      action: "UPDATE",
      entityType: "LAB_TRIP",
      entityId: trip.id,
      entityLabel: trip.tripNumber,
      summary: `Received ${trip.item.sku} back from lab ${trip.lab.name} (${trip.tripNumber})${certificateNumber ? `, certificate ${certificateNumber}` : ""}`,
    });
    refresh(trip.itemId);
    return { ok: true, message: `${trip.tripNumber} closed — ${trip.item.sku} is back in stock.` };
  } catch (err) {
    return toActionError(err);
  }
}

/** The stone came back without being examined (or never left): closes the trip, stone back in stock. */
export async function cancelLabTrip(tripId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to cancel a lab trip." };
  try {
    const trip = await requireTrip(session, tripId);
    if (trip.status !== "OUT") throw new CustodyError(`${trip.tripNumber} is already closed.`);
    const note = text(formData.get("note"));

    await db.$transaction(async (tx) => {
      const closed = await tx.labTrip.updateMany({ where: { id: trip.id, status: "OUT" }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelNote: note } });
      if (closed.count !== 1) throw new CustodyError(`${trip.tripNumber} was just closed by someone else — refresh the page.`);
      await tx.inventoryItem.updateMany({ where: { id: trip.itemId, status: "AT_LAB" }, data: { status: "IN_STOCK" } });
      await recordMovement(tx, {
        itemId: trip.itemId,
        type: "LAB_CANCELLED",
        holder: { type: "SHOP", branchId: trip.item.branchId },
        quantity: 1,
        source: { type: "LAB_TRIP", id: trip.id, ref: trip.tripNumber },
        note: note ?? "Returned without a certificate",
        staffId: session.staffId,
      });
    });

    await logActivity(session, {
      action: "UPDATE",
      entityType: "LAB_TRIP",
      entityId: trip.id,
      entityLabel: trip.tripNumber,
      summary: `Cancelled ${trip.tripNumber} — ${trip.item.sku} returned from ${trip.lab.name} without a certificate`,
    });
    refresh(trip.itemId);
    return { ok: true, message: `${trip.tripNumber} cancelled — ${trip.item.sku} is back in stock.` };
  } catch (err) {
    return toActionError(err);
  }
}

/** Note what the lab charged, after someone who can't see costs took the stone back. Reference only — no cost change, no posting. */
export async function recordLabFee(tripId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canViewCost(session.roles)) return { error: "Only an Owner, Admin or Accountant can enter a lab's fee." };
  try {
    const trip = await requireTrip(session, tripId);
    if (trip.status !== "RECEIVED") throw new CustodyError("The fee is entered once the stone is back.");
    const fee = parseAmount(formData.get("fee"), "fee");
    if (fee === null) throw new CustodyError("Enter the fee (0 if the lab charged nothing).");
    const claimed = await db.labTrip.updateMany({ where: { id: trip.id, fee: null }, data: { fee, feeRecordedAt: new Date() } });
    if (claimed.count !== 1) throw new CustodyError(`A fee is already recorded for ${trip.tripNumber}.`);
    await logActivity(session, {
      action: "UPDATE",
      entityType: "LAB_TRIP",
      entityId: trip.id,
      entityLabel: trip.tripNumber,
      summary: `Entered the lab's fee for ${trip.tripNumber} (${trip.item.sku})`,
    });
    refresh(trip.itemId);
    return { ok: true, message: "Fee recorded." };
  } catch (err) {
    return toActionError(err);
  }
}
