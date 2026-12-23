import "server-only";
import type { StockHolderType, StockMovementType } from "@prisma/client";
import type { DbClient } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";

/**
 * Who holds the item once the movement has happened. `name` is stored as a
 * snapshot (history must still read correctly after a broker or cutter is
 * renamed); the ids are optional links to the live record.
 */
export type MovementHolder = {
  type: StockHolderType;
  name?: string | null;
  brokerId?: string | null;
  customerId?: string | null;
  supplierId?: string | null;
  branchId?: string | null;
  /** Cutter or lab from the directory (ServiceParty). */
  servicePartyId?: string | null;
};

export type MovementInput = {
  itemId: string;
  type: StockMovementType;
  holder: MovementHolder;
  /** When it physically happened — defaults to now. Staff often record a hand-over a day late. */
  occurredAt?: Date;
  quantity?: number | null;
  caratBefore?: number | null;
  caratAfter?: number | null;
  amount?: number | null;
  /** True when `amount` is a cost-side figure (fee, agreed price) that only canViewCost roles may see. */
  amountIsCost?: boolean;
  /** What produced it: { type: "SALE", id, ref: "INV-…" }. Plain strings on purpose — see the schema comment. */
  source?: { type: string; id?: string | null; ref?: string | null };
  note?: string | null;
  /** Who recorded it. Null only for system/backfill rows. */
  staffId?: string | null;
  /**
   * Only needed outside a logged-in request (a webhook, a cron job): there is
   * no session cookie for the tenant extension to read the business from, so
   * the caller names it. Inside a request, leave it out.
   */
  businessId?: string;
};

/**
 * Appends one row to an item's movement history. This is the ONLY writer of
 * StockMovement, and it only ever inserts.
 *
 * Always pass the `tx` of the transaction that makes the change being
 * recorded, so the history and the change commit (or roll back) together:
 *
 *   await db.$transaction(async (tx) => {
 *     await tx.inventoryItem.update({ where: { id }, data: { status: "AT_LAB" } });
 *     await recordMovement(tx, {
 *       itemId: id,
 *       type: "SENT_TO_LAB",
 *       holder: { type: "LAB", name: "GRL" },
 *       source: { type: "GEMLAB_ORDER", id: order.id, ref: order.reference },
 *       staffId: session.staffId,
 *     });
 *   });
 *
 * It records history; it does not move the item. The caller changes
 * InventoryItem.status (the single source of truth for where an item is now)
 * in the same transaction.
 *
 * For a flow that keeps its own order rows (the in-house lab), that is all
 * that is needed: while the item is AT_LAB with no open LabTrip, "Where is my
 * stock" and the item page show the holder name, date and reference from the
 * latest SENT_TO_LAB movement. When the stone is back, set the status to
 * IN_STOCK and record BACK_FROM_LAB with holder { type: "SHOP", branchId }
 * (LAB_CANCELLED if it came back without a report). Guard the status change
 * with `updateMany({ where: { id, status: "IN_STOCK" } })` and check the
 * count, so a stone that was sold a moment earlier is not sent out.
 */
export async function recordMovement(client: DbClient, input: MovementInput) {
  const businessId = input.businessId ?? (await requireCurrentBusinessId());
  return client.stockMovement.create({ data: toRow(input, businessId) });
}

/** Several movements in one insert (every line of a sale, a bulk import), same rules as recordMovement. */
export async function recordMovements(client: DbClient, inputs: MovementInput[]) {
  if (inputs.length === 0) return;
  const fallbackBusinessId = inputs.every((i) => i.businessId) ? null : await requireCurrentBusinessId();
  await client.stockMovement.createMany({
    data: inputs.map((input) => toRow(input, input.businessId ?? fallbackBusinessId!)),
  });
}

function toRow(input: MovementInput, businessId: string) {
  return {
    businessId,
    itemId: input.itemId,
    type: input.type,
    occurredAt: input.occurredAt ?? new Date(),
    holderType: input.holder.type,
    holderName: input.holder.name ?? null,
    holderBrokerId: input.holder.brokerId ?? null,
    holderCustomerId: input.holder.customerId ?? null,
    holderSupplierId: input.holder.supplierId ?? null,
    holderBranchId: input.holder.branchId ?? null,
    holderServicePartyId: input.holder.servicePartyId ?? null,
    quantity: input.quantity ?? null,
    caratBefore: input.caratBefore ?? null,
    caratAfter: input.caratAfter ?? null,
    amount: input.amount ?? null,
    amountIsCost: input.amountIsCost ?? false,
    sourceType: input.source?.type ?? null,
    sourceId: input.source?.id ?? null,
    sourceRef: input.source?.ref ?? null,
    note: input.note?.trim() || null,
    staffId: input.staffId ?? null,
  };
}
