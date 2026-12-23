import "server-only";
import type { GemLabSubmissionStatus } from "@prisma/client";
import { db, type TxClient } from "./db";
import { recordMovement } from "./stockMovements";
import { labShortName } from "./gemlabContract";

/**
 * Where a stone physically is while a connected lab certifies it.
 *
 *  - Sending a request moves nothing: the stone is still in the shop until
 *    somebody carries it over.
 *  - The lab confirming receipt is the hand-over: the stone becomes AT_LAB,
 *    so it can't be sold or shown to the public while it is away.
 *  - The lab finishing (certified or rejected) moves nothing either: the
 *    stone is still on the lab's counter. Someone in the shop confirms it is
 *    back (receiveStoneFromConnectedLab in certification/actions.ts).
 */
export const GEMLAB_MOVEMENT_SOURCE = "GEMLAB_ORDER";

type Request = {
  id: string;
  businessId: string;
  inventoryItemId: string;
  status: GemLabSubmissionStatus;
  laboratoryName: string;
  requestedByStaffId: string;
};

/** The lab can only have taken the stone in once: on the first news after REQUESTED. */
export function labJustTookStoneIn(before: GemLabSubmissionStatus, after: GemLabSubmissionStatus) {
  return before === "REQUESTED" && (after === "RECEIVED" || after === "CERTIFIED");
}

/**
 * Call in the transaction that stores the request's new status. Only a single
 * piece that is in stock is moved: a reserved piece or one in repair keeps
 * the status someone gave it, and a line holding several pieces can't be
 * "at the lab" as a whole. Runs from the scheduled refresh too, where there
 * is no session, so the business is always named.
 */
export async function markStoneAtLab(tx: TxClient, request: Request, news: { sampleNumber: string | null; at: Date | null }) {
  const moved = await tx.inventoryItem.updateMany({
    where: { id: request.inventoryItemId, businessId: request.businessId, status: "IN_STOCK", quantity: 1 },
    data: { status: "AT_LAB" },
  });
  if (moved.count !== 1) return false;
  const now = new Date();
  await recordMovement(tx, {
    businessId: request.businessId,
    itemId: request.inventoryItemId,
    type: "SENT_TO_LAB",
    occurredAt: news.at && news.at < now ? news.at : now,
    holder: { type: "LAB", name: labShortName(request.laboratoryName) },
    quantity: 1,
    source: { type: GEMLAB_MOVEMENT_SOURCE, id: request.id, ref: news.sampleNumber },
    note: "The lab confirmed it has the stone",
    staffId: request.requestedByStaffId,
  });
  return true;
}

/** The request a stone is away for, when it is AT_LAB through a connected lab and not on an outside lab trip. */
export async function connectedLabHolding(item: { id: string; businessId: string; status: string }) {
  if (item.status !== "AT_LAB") return null;
  const [trip, sent] = await Promise.all([
    db.labTrip.findFirst({ where: { itemId: item.id, status: "OUT" }, select: { id: true } }),
    db.stockMovement.findFirst({ where: { itemId: item.id, type: "SENT_TO_LAB" }, orderBy: { createdAt: "desc" } }),
  ]);
  if (trip || !sent || sent.sourceType !== GEMLAB_MOVEMENT_SOURCE || !sent.sourceId) return null;
  const request = await db.gemLabSubmission.findFirst({ where: { id: sent.sourceId, businessId: item.businessId, inventoryItemId: item.id } });
  return request ? { request, labName: labShortName(request.laboratoryName), sampleNumber: sent.sourceRef } : null;
}
