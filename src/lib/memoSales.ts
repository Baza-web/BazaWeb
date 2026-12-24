import "server-only";
import crypto from "node:crypto";
import type { PaymentMethod } from "@prisma/client";
import type { TxClient } from "./db";
import type { SessionPayload } from "./auth";
import { round2 } from "./utils";
import { recordMovement } from "./stockMovements";
import { postSaleJournalEntry } from "./ledger";
import { earnRewardsForSale } from "./rewards";
import { saleCostSplit } from "./saleCost";
import { itemStatusAfterMemo, memoOutstanding, memoStatusFor, OPEN_MEMO_STATUSES } from "./memoMath";
import { CustodyError } from "./custodyJobs";

/**
 * The parts of the memo (consignment out) flow that touch stock status and
 * sales, shared by the memo actions, the sale actions and sale voiding so
 * the three can never disagree about where a piece is.
 */

type MemoParty = {
  id: string;
  memoNumber: string;
  branchId: string;
  brokerId: string | null;
  customerId: string | null;
  broker: { name: string } | null;
  customer: { name: string } | null;
};

/** Who is holding a memo's pieces, as a movement holder. A buyer holds them on approval (BUYER) until they pay. */
export function memoHolder(memo: Pick<MemoParty, "brokerId" | "customerId" | "broker" | "customer">) {
  if (memo.customerId) return { type: "BUYER" as const, name: memo.customer?.name ?? "Buyer", customerId: memo.customerId };
  return { type: "BROKER" as const, name: memo.broker?.name ?? "Broker", brokerId: memo.brokerId };
}

export function memoPartyName(memo: Pick<MemoParty, "broker" | "customer">) {
  return memo.customer?.name ?? memo.broker?.name ?? "—";
}

/** Pieces of this stock line still out on any open memo. */
export async function piecesOutOnMemo(tx: TxClient, itemId: string) {
  const lines = await tx.brokerMemoItem.findMany({
    where: { inventoryItemId: itemId, memo: { status: { in: OPEN_MEMO_STATUSES } } },
    select: { quantity: true, returnedQuantity: true, soldQuantity: true },
  });
  return lines.reduce((s, l) => s + memoOutstanding(l), 0);
}

/**
 * Re-derives an item's status after pieces moved between shop, memo and
 * sold. Only ever touches the statuses this flow owns — an item at a cutter,
 * lab, repair or in transit is left exactly as it is, and so is one at a
 * booth while it still has a piece there.
 *
 * RETURNED_TO_OWNER (a consigned stone whose unsold pieces went back to the
 * supplier) is final unless a voided sale puts a piece back in our hands or
 * back out on a memo: then the stone is in our care again, still theirs.
 */
export async function syncItemStatusAfterMemo(tx: TxClient, itemId: string) {
  const item = await tx.inventoryItem.findUniqueOrThrow({ where: { id: itemId }, select: { status: true, quantity: true } });
  if (item.status === "AT_BOOTH" && item.quantity > 0) return item.status;
  if (item.status !== "AT_BOOTH" && item.status !== "IN_STOCK" && item.status !== "CONSIGNMENT" && item.status !== "SOLD" && item.status !== "RETURNED_TO_OWNER") return item.status;
  const out = await piecesOutOnMemo(tx, itemId);
  if (item.status === "RETURNED_TO_OWNER") {
    if (item.quantity <= 0 && out <= 0) return item.status;
    await tx.consignmentIn.updateMany({ where: { itemId }, data: { returnedAt: null, returnedQuantity: null } });
  }
  const next = itemStatusAfterMemo(item.quantity, out);
  if (next !== item.status) await tx.inventoryItem.update({ where: { id: itemId }, data: { status: next } });
  return next;
}

export async function syncMemoStatus(tx: TxClient, memoId: string) {
  const lines = await tx.brokerMemoItem.findMany({ where: { memoId }, select: { quantity: true, returnedQuantity: true, soldQuantity: true } });
  const status = memoStatusFor(lines);
  await tx.brokerMemo.update({ where: { id: memoId }, data: { status } });
  return status;
}

function invoiceNumber() {
  const random = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `INV-${Date.now().toString(36).toUpperCase()}-${random}`;
}

export type MemoSoldLine = { memoItemId: string; inventoryItemId: string; quantity: number; priceEach: number };

/**
 * Pieces kept by the broker's buyer / the buyer become one real Sale — the
 * same records a counter sale writes (sale, payment, income, journal entry,
 * rewards, movement) except that no stock is taken: it left the shop when the
 * memo was issued. Each sale line points back at its memo line, so voiding
 * the sale puts the pieces back out on the memo (see deletion.ts).
 */
export async function recordMemoSale(
  tx: TxClient,
  session: SessionPayload,
  memo: MemoParty,
  lines: MemoSoldLine[],
  payment: { amountPaid: number; method: PaymentMethod },
  businessId: string,
) {
  if (lines.length === 0) return null;

  const items = await tx.inventoryItem.findMany({
    where: { id: { in: lines.map((l) => l.inventoryItemId) } },
    select: { id: true, sku: true, name: true, costPrice: true, consignmentIn: { select: { agreedPrice: true } } },
  });
  const costLines = lines.map((line) => {
    const item = items.find((i) => i.id === line.inventoryItemId);
    if (!item) throw new CustodyError("One of the items on this memo no longer exists.");
    if (item.consignmentIn && item.consignmentIn.agreedPrice === null) {
      throw new CustodyError(
        `${item.sku} is held on consignment and has no agreed price yet. Ask the Owner, an Admin or the Accountant to enter it on the item page, then record the sale.`,
      );
    }
    return { ...line, item, consignedCostEach: item.consignmentIn ? item.consignmentIn.agreedPrice : null };
  });

  const total = round2(costLines.reduce((s, l) => s + round2(l.priceEach * l.quantity), 0));
  const amountPaid = round2(Math.min(Math.max(payment.amountPaid, 0), total));
  const paymentStatus = amountPaid >= total ? "PAID" : amountPaid > 0 ? "PARTIAL" : "UNPAID";
  const buyerName = memo.customer?.name ?? (memo.broker ? `Buyer via ${memo.broker.name}` : "Buyer");

  const sale = await tx.sale.create({
    data: {
      invoiceNumber: invoiceNumber(),
      customerId: memo.customerId,
      branchId: memo.branchId,
      staffId: session.staffId,
      subtotal: total,
      discount: 0,
      tax: 0,
      total,
      amountPaid,
      paymentStatus,
      paymentMethod: payment.method,
      notes: `Sold on memo ${memo.memoNumber}${memo.broker ? ` through broker ${memo.broker.name}` : ""}.`,
      businessId,
      items: {
        create: costLines.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          quantity: l.quantity,
          priceEach: l.priceEach,
          consignedCostEach: l.consignedCostEach,
          brokerMemoItemId: l.memoItemId,
          businessId,
        })),
      },
      payments: amountPaid > 0 ? { create: { amount: amountPaid, method: payment.method, recordedById: session.staffId, businessId } } : undefined,
    },
  });

  for (const l of costLines) {
    await recordMovement(tx, {
      itemId: l.inventoryItemId,
      type: "MEMO_SOLD",
      holder: { type: "CUSTOMER", name: buyerName, customerId: memo.customerId },
      quantity: l.quantity,
      amount: round2(l.priceEach * l.quantity),
      source: { type: "SALE", id: sale.id, ref: sale.invoiceNumber },
      note: `Sold on memo ${memo.memoNumber}`,
      staffId: session.staffId,
    });
  }

  await tx.ledgerEntry.create({
    data: { branchId: memo.branchId, type: "INCOME", amount: total, description: `Sale ${sale.invoiceNumber}`, saleId: sale.id, businessId },
  });
  await postSaleJournalEntry(
    session,
    { id: sale.id, invoiceNumber: sale.invoiceNumber, branchId: memo.branchId, total, amountPaid, tax: 0, taxAccountId: null },
    saleCostSplit(costLines.map((l) => ({ quantity: l.quantity, consignedCostEach: l.consignedCostEach, inventoryItem: { costPrice: l.item.costPrice } }))),
    tx,
  );
  await earnRewardsForSale(memo.customerId, sale.id, total, tx);
  return sale;
}
