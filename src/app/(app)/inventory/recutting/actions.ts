"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canManageInventory, canViewCost } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { recordMovement } from "@/lib/stockMovements";
import { postRecutFee, postRecutFeePayment } from "@/lib/custodyLedger";
import { checkRecutWeights, recutOutcome, round3 } from "@/lib/recutMath";
import {
  CustodyError,
  assertNoPendingEdit,
  assertNotFuture,
  isUniqueClash,
  nextRecutJobNumber,
  parseAmount,
  parseDay,
  requireCustodyItem,
  text,
  toActionError,
  type ActionResult,
} from "@/lib/custodyJobs";
import { cleanGemDetail } from "@/lib/gemDetails";

function refresh(itemId: string) {
  revalidatePath(`/inventory/${itemId}`);
  revalidatePath("/inventory");
  revalidatePath("/inventory/where");
  revalidatePath("/inventory/recutting");
  revalidatePath("/dashboard");
}

function parseWeight(value: FormDataEntryValue | null, label: string): number {
  const n = Number(String(value ?? "").trim());
  if (!Number.isFinite(n) || n <= 0) throw new CustodyError(`Enter the ${label} in carats — it must be more than 0.`);
  return round3(n);
}

/** Hand a stone to a cutter: opens job RC-00n and makes the stone unsellable until it is received back or the job is cancelled. */
export async function sendToCutter(itemId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to send stock to a cutter." };
  try {
    const item = await requireCustodyItem(session, itemId);
    if (item.status !== "IN_STOCK") throw new CustodyError("Only a stone that is in stock can be sent to a cutter.");
    if (item.quantity !== 1) {
      throw new CustodyError(`Sending to a cutter works one piece at a time — this stock number holds ${item.quantity} pieces.`);
    }
    if (await db.consignmentIn.findUnique({ where: { itemId: item.id }, select: { id: true } })) {
      // A cutter's fee is added to OUR cost of a stone; this one belongs to a supplier.
      throw new CustodyError("This stone is held on consignment for a supplier, so recutting isn't recorded for it here.");
    }
    await assertNoPendingEdit(item.id);

    const cutterId = text(formData.get("cutterId"));
    const cutter = cutterId ? await db.serviceParty.findFirst({ where: { id: cutterId, kind: "CUTTER", active: true } }) : null;
    if (!cutter) throw new CustodyError("Choose a cutter. Add one under Cutters & labs if the list is empty.");
    const sentAt = parseDay(formData.get("sentAt"), "date sent", { required: true })!;
    assertNotFuture(sentAt, "date sent");
    const weightSent = parseWeight(formData.get("weightSent"), "weight sent");
    const expectedReturnAt = parseDay(formData.get("expectedReturnAt"), "expected return date");
    if (expectedReturnAt && expectedReturnAt.getTime() < sentAt.getTime() - 86_400_000) {
      throw new CustodyError("The expected return date can't be before the date sent.");
    }
    const note = text(formData.get("note"));
    const businessId = await requireCurrentBusinessId();

    const create = () =>
      db.$transaction(async (tx) => {
        // Status guard inside the transaction: if a sale or another send got there first, nothing happens.
        const moved = await tx.inventoryItem.updateMany({ where: { id: item.id, status: "IN_STOCK", quantity: 1 }, data: { status: "WITH_CUTTER" } });
        if (moved.count !== 1) throw new CustodyError("This stone was just sold or moved by someone else — refresh and check where it is.");
        const job = await tx.recutJob.create({
          data: {
            businessId,
            jobNumber: await nextRecutJobNumber(tx),
            itemId: item.id,
            cutterId: cutter.id,
            sentAt,
            weightSent,
            expectedReturnAt,
            sendNote: note,
            sentById: session.staffId,
          },
        });
        await recordMovement(tx, {
          itemId: item.id,
          type: "SENT_TO_CUTTER",
          occurredAt: sentAt,
          holder: { type: "CUTTER", name: cutter.name, servicePartyId: cutter.id },
          quantity: 1,
          caratAfter: weightSent,
          source: { type: "RECUT_JOB", id: job.id, ref: job.jobNumber },
          note,
          staffId: session.staffId,
        });
        return job;
      });

    let job;
    try {
      job = await create();
    } catch (err) {
      if (!isUniqueClash(err)) throw err;
      job = await create(); // two sends at the same instant picked the same number — take the next one
    }

    await logActivity(session, {
      action: "CREATE",
      entityType: "RECUT_JOB",
      entityId: job.id,
      entityLabel: job.jobNumber,
      summary: `Sent ${item.sku} to cutter ${cutter.name} (${job.jobNumber}, ${weightSent} ct)`,
    });
    refresh(item.id);
    return { ok: true, message: `${job.jobNumber} opened — ${item.sku} is now with ${cutter.name}.` };
  } catch (err) {
    return toActionError(err);
  }
}

async function requireJob(session: Awaited<ReturnType<typeof requireSessionOrRedirect>>, jobId: string) {
  const job = await db.recutJob.findFirst({
    where: { id: jobId, item: branchScope(session) },
    include: { item: true, cutter: { select: { id: true, name: true } } },
  });
  if (!job) throw new CustodyError("That recut job isn't in your branch, or no longer exists.");
  return job;
}

/**
 * The stone is back: records the new weight and weight lost, puts the stone
 * back in stock at its new carat weight and — when the person receiving may
 * see costs and enters a fee — adds the fee to the stone's cost and posts it.
 * Someone who can't see costs still receives the stone; the fee is then left
 * "to be entered" for an Owner, Admin or Accountant (recordRecutFee).
 */
export async function receiveFromCutter(jobId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to receive stock back from a cutter." };
  try {
    const job = await requireJob(session, jobId);
    if (job.status !== "OUT") throw new CustodyError(`${job.jobNumber} is already closed.`);
    await assertNoPendingEdit(job.itemId);

    const receivedAt = parseDay(formData.get("receivedAt"), "date received", { required: true })!;
    assertNotFuture(receivedAt, "date received");
    if (receivedAt.getTime() < job.sentAt.getTime() - 86_400_000) throw new CustodyError("The date received can't be before the date the stone was sent.");
    const weightReceived = parseWeight(formData.get("weightReceived"), "new weight");
    const overrideReason = text(formData.get("overrideReason"), 300);
    const weights = checkRecutWeights(job.weightSent, weightReceived, {
      confirmed: formData.get("overrideConfirmed") === "on",
      reason: overrideReason,
    });
    if (!weights.ok) throw new CustodyError(weights.error);
    const note = text(formData.get("note"));

    // Money only from people who may see costs; anyone else's fee fields are ignored, not trusted.
    const mayEnterFee = canViewCost(session.roles);
    const fee = mayEnterFee ? parseAmount(formData.get("fee"), "fee") : null;
    const feePaid = mayEnterFee && fee !== null && fee > 0 && formData.get("feePaid") === "on";
    const outcome = recutOutcome({ weightSent: job.weightSent, weightReceived, costBefore: job.item.costPrice, fee: fee ?? 0 });

    await db.$transaction(async (tx) => {
      const closed = await tx.recutJob.updateMany({ where: { id: job.id, status: "OUT" }, data: { status: "RECEIVED" } });
      if (closed.count !== 1) throw new CustodyError(`${job.jobNumber} was just closed by someone else — refresh the page.`);

      let feeJournalEntryId: string | null = null;
      if (fee !== null && fee > 0) {
        feeJournalEntryId = await postRecutFee(
          session,
          { jobNumber: job.jobNumber, sku: job.item.sku, partyName: job.cutter.name, amount: fee, paid: feePaid, date: receivedAt, branchId: job.item.branchId },
          tx,
        );
      }
      await tx.recutJob.update({
        where: { id: job.id },
        data: {
          receivedAt,
          weightReceived,
          weightLost: outcome.weightLost,
          weightOverrideReason: weights.overridden ? overrideReason : null,
          receiveNote: note,
          receivedById: session.staffId,
          ...(fee !== null
            ? { fee, feePaid, feeRecordedAt: new Date(), feePaidAt: feePaid ? receivedAt : null, costBefore: job.item.costPrice, costAfter: outcome.costAfter, feeJournalEntryId }
            : {}),
        },
      });
      await tx.inventoryItem.update({
        where: { id: job.itemId },
        data: { status: "IN_STOCK", caratWeight: weightReceived, dimensionsMm: cleanGemDetail("dimensionsMm", formData.get("dimensionsMm")), ...(fee !== null && fee > 0 ? { costPrice: outcome.costAfter } : {}) },
      });
      await recordMovement(tx, {
        itemId: job.itemId,
        type: "BACK_FROM_CUTTER",
        occurredAt: receivedAt,
        holder: { type: "SHOP", branchId: job.item.branchId },
        quantity: 1,
        caratBefore: job.weightSent,
        caratAfter: weightReceived,
        amount: fee !== null && fee > 0 ? fee : undefined,
        amountIsCost: true,
        source: { type: "RECUT_JOB", id: job.id, ref: job.jobNumber },
        note: [weights.overridden ? `Weight above weight sent accepted: ${overrideReason}` : null, note].filter(Boolean).join(" — ") || null,
        staffId: session.staffId,
      });
    });

    await logActivity(session, {
      action: "UPDATE",
      entityType: "RECUT_JOB",
      entityId: job.id,
      entityLabel: job.jobNumber,
      summary: `Received ${job.item.sku} back from cutter ${job.cutter.name} (${job.jobNumber}): ${job.weightSent} ct → ${weightReceived} ct`,
    });
    refresh(job.itemId);
    return {
      ok: true,
      message:
        fee === null
          ? `${job.jobNumber} received. The cutter's fee still has to be entered${mayEnterFee ? "." : " by an Owner, Admin or Accountant."}`
          : `${job.jobNumber} received.`,
    };
  } catch (err) {
    return toActionError(err);
  }
}

/** The stone came back untouched (or never left): closes the job and puts the stone back in stock exactly as it was. */
export async function cancelRecutJob(jobId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to cancel a recut job." };
  try {
    const job = await requireJob(session, jobId);
    if (job.status !== "OUT") throw new CustodyError(`${job.jobNumber} is already closed.`);
    const note = text(formData.get("note"));

    await db.$transaction(async (tx) => {
      const closed = await tx.recutJob.updateMany({
        where: { id: job.id, status: "OUT" },
        data: { status: "CANCELLED", cancelledAt: new Date(), cancelNote: note },
      });
      if (closed.count !== 1) throw new CustodyError(`${job.jobNumber} was just closed by someone else — refresh the page.`);
      await tx.inventoryItem.updateMany({ where: { id: job.itemId, status: "WITH_CUTTER" }, data: { status: "IN_STOCK" } });
      await recordMovement(tx, {
        itemId: job.itemId,
        type: "CUTTER_CANCELLED",
        holder: { type: "SHOP", branchId: job.item.branchId },
        quantity: 1,
        source: { type: "RECUT_JOB", id: job.id, ref: job.jobNumber },
        note: note ?? "Returned uncut — nothing changed",
        staffId: session.staffId,
      });
    });

    await logActivity(session, {
      action: "UPDATE",
      entityType: "RECUT_JOB",
      entityId: job.id,
      entityLabel: job.jobNumber,
      summary: `Cancelled ${job.jobNumber} — ${job.item.sku} returned uncut from ${job.cutter.name}`,
    });
    refresh(job.itemId);
    return { ok: true, message: `${job.jobNumber} cancelled — ${job.item.sku} is back in stock, unchanged.` };
  } catch (err) {
    return toActionError(err);
  }
}

/** Enter the cutter's fee after the stone was received by someone who couldn't see costs. Adds it to the stone's cost and posts it. */
export async function recordRecutFee(jobId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canViewCost(session.roles)) return { error: "Only an Owner, Admin or Accountant can enter a cutter's fee." };
  try {
    const job = await requireJob(session, jobId);
    if (job.status !== "RECEIVED") throw new CustodyError("The fee is entered once the stone has been received back.");
    if (job.fee !== null) throw new CustodyError(`A fee is already recorded for ${job.jobNumber}.`);
    const fee = parseAmount(formData.get("fee"), "fee");
    if (fee === null) throw new CustodyError("Enter the fee (0 if the cutter charged nothing).");
    const feePaid = fee > 0 && formData.get("feePaid") === "on";
    // The fee becomes part of the stone's cost — only meaningful while we still own it.
    if (fee > 0 && (job.item.quantity < 1 || job.item.status === "SOLD" || job.item.status === "RETURNED_TO_OWNER")) {
      throw new CustodyError(
        "This stone has already left stock, so the fee can no longer be added to its cost. Record it as an expense under Accounting instead.",
      );
    }
    if (fee > 0) await assertNoPendingEdit(job.itemId);
    const now = new Date();
    const costAfter = recutOutcome({ weightSent: job.weightSent, weightReceived: job.weightReceived ?? job.weightSent, costBefore: job.item.costPrice, fee }).costAfter;

    await db.$transaction(async (tx) => {
      const claimed = await tx.recutJob.updateMany({ where: { id: job.id, fee: null }, data: { fee, feePaid, feeRecordedAt: now, feePaidAt: feePaid ? now : null } });
      if (claimed.count !== 1) throw new CustodyError("Someone else just entered this fee — refresh the page.");
      if (fee > 0) {
        const feeJournalEntryId = await postRecutFee(
          session,
          { jobNumber: job.jobNumber, sku: job.item.sku, partyName: job.cutter.name, amount: fee, paid: feePaid, date: now, branchId: job.item.branchId },
          tx,
        );
        await tx.recutJob.update({ where: { id: job.id }, data: { costBefore: job.item.costPrice, costAfter, feeJournalEntryId } });
        await tx.inventoryItem.update({ where: { id: job.itemId }, data: { costPrice: costAfter } });
        await recordMovement(tx, {
          itemId: job.itemId,
          type: "ADJUSTMENT",
          holder: { type: "SHOP", branchId: job.item.branchId },
          amount: fee,
          amountIsCost: true,
          source: { type: "RECUT_JOB", id: job.id, ref: job.jobNumber },
          note: "Cutter's fee added to cost",
          staffId: session.staffId,
        });
      }
    });

    await logActivity(session, {
      action: "UPDATE",
      entityType: "RECUT_JOB",
      entityId: job.id,
      entityLabel: job.jobNumber,
      summary: `Entered the cutter's fee for ${job.jobNumber} (${job.item.sku})`,
    });
    refresh(job.itemId);
    return { ok: true, message: fee > 0 ? "Fee recorded and added to the stone's cost." : "Recorded: no fee." };
  } catch (err) {
    return toActionError(err);
  }
}

/** The cutter has now been paid for a fee that was recorded as unpaid. */
export async function markRecutFeePaid(jobId: string): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canViewCost(session.roles)) return { error: "Only an Owner, Admin or Accountant can mark a fee as paid." };
  try {
    const job = await requireJob(session, jobId);
    if (job.fee === null || job.fee <= 0) throw new CustodyError("There is no fee to pay on this job.");
    if (job.feePaid) throw new CustodyError("This fee is already marked as paid.");
    const now = new Date();

    await db.$transaction(async (tx) => {
      const claimed = await tx.recutJob.updateMany({ where: { id: job.id, feePaid: false }, data: { feePaid: true, feePaidAt: now } });
      if (claimed.count !== 1) throw new CustodyError("Someone else just marked this fee as paid — refresh the page.");
      const feePaymentJournalEntryId = await postRecutFeePayment(
        session,
        { jobNumber: job.jobNumber, sku: job.item.sku, partyName: job.cutter.name, amount: job.fee!, date: now, branchId: job.item.branchId },
        tx,
      );
      await tx.recutJob.update({ where: { id: job.id }, data: { feePaymentJournalEntryId } });
    });

    await logActivity(session, {
      action: "UPDATE",
      entityType: "RECUT_JOB",
      entityId: job.id,
      entityLabel: job.jobNumber,
      summary: `Marked the cutter's fee as paid for ${job.jobNumber} (${job.item.sku})`,
    });
    refresh(job.itemId);
    return { ok: true, message: "Fee marked as paid." };
  } catch (err) {
    return toActionError(err);
  }
}
