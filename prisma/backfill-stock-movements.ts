/**
 * One-off backfill for stone custody: gives every inventory item that predates
 * the movement history an "Opening record", plus the movement behind its
 * current state where that can be read straight off existing rows:
 *
 *   - sold            → the sale it was sold on
 *   - in transit      → the open branch transfer
 *   - on consignment  → each memo line still outstanding
 *
 * Idempotent: safe to run again at any time (after an interrupted run, or
 * after restoring an older backup) — an item that already has an opening /
 * "added to stock" record is skipped, and a current-state movement is only
 * written if that exact one isn't there yet. It only ever INSERTS movements;
 * it never changes an item, a sale, a memo or a transfer.
 *
 *   node_modules/.bin/tsx prisma/backfill-stock-movements.ts            # dry run, prints what it would add
 *   node_modules/.bin/tsx prisma/backfill-stock-movements.ts --apply    # writes
 */
import { PrismaClient, type Prisma, type ItemStatus } from "@prisma/client";

const db = new PrismaClient();
const APPLY = process.argv.includes("--apply");

const STATUS_WORDS: Record<ItemStatus, string> = {
  IN_STOCK: "In stock",
  RESERVED: "Reserved",
  SOLD: "Sold",
  IN_REPAIR: "In repair",
  CONSIGNMENT: "On consignment",
  IN_TRANSIT: "In transit",
  WITH_CUTTER: "With cutter",
  AT_LAB: "At lab",
  AT_BOOTH: "At a booth",
  RETURNED_TO_OWNER: "Returned to owner",
};

async function main() {
  const businesses = await db.business.findMany({ select: { id: true, name: true } });
  let grandTotal = 0;

  for (const business of businesses) {
    const businessId = business.id;
    const rows: Prisma.StockMovementCreateManyInput[] = [];

    const [items, existing] = await Promise.all([
      db.inventoryItem.findMany({
        where: { businessId },
        select: { id: true, status: true, quantity: true, caratWeight: true, branchId: true, createdAt: true },
      }),
      db.stockMovement.findMany({ where: { businessId }, select: { itemId: true, type: true, sourceId: true } }),
    ]);
    const hasOpening = new Set(existing.filter((m) => m.type === "OPENING" || m.type === "CREATED").map((m) => m.itemId));
    const seen = new Set(existing.map((m) => `${m.itemId}|${m.type}|${m.sourceId ?? ""}`));
    const missing = (itemId: string, type: string, sourceId: string) => !seen.has(`${itemId}|${type}|${sourceId}`);

    for (const item of items) {
      if (hasOpening.has(item.id)) continue;
      rows.push({
        businessId,
        itemId: item.id,
        type: "OPENING",
        occurredAt: item.createdAt,
        holderType: "SHOP",
        holderBranchId: item.branchId,
        quantity: item.quantity,
        caratAfter: item.caratWeight,
        sourceType: "BACKFILL",
        note: `Opening record — history before this date was not tracked. Status at the time of the record: ${STATUS_WORDS[item.status]}.`,
      });
    }

    // Sold: the most recent sale of each sold item.
    const soldIds = items.filter((i) => i.status === "SOLD").map((i) => i.id);
    if (soldIds.length > 0) {
      const saleItems = await db.saleItem.findMany({
        where: { businessId, inventoryItemId: { in: soldIds } },
        include: { sale: { include: { customer: { select: { id: true, name: true } } } } },
        orderBy: { sale: { createdAt: "desc" } },
      });
      const done = new Set<string>();
      for (const si of saleItems) {
        if (done.has(si.inventoryItemId)) continue;
        done.add(si.inventoryItemId);
        if (!missing(si.inventoryItemId, "SOLD", si.saleId)) continue;
        rows.push({
          businessId,
          itemId: si.inventoryItemId,
          type: "SOLD",
          occurredAt: si.sale.createdAt,
          holderType: "CUSTOMER",
          holderName: si.sale.customer?.name ?? "Walk-in customer",
          holderCustomerId: si.sale.customer?.id ?? null,
          quantity: si.quantity,
          amount: Math.round(si.priceEach * si.quantity * 100) / 100,
          sourceType: "SALE",
          sourceId: si.saleId,
          sourceRef: si.sale.invoiceNumber,
          staffId: si.sale.staffId,
          note: "From existing sale record",
        });
      }
    }

    // In transit: the open transfer.
    const transfers = await db.stockTransfer.findMany({ where: { businessId, status: "IN_TRANSIT" } });
    for (const t of transfers) {
      if (!missing(t.inventoryItemId, "TRANSFER_SENT", t.id)) continue;
      rows.push({
        businessId,
        itemId: t.inventoryItemId,
        type: "TRANSFER_SENT",
        occurredAt: t.sentAt,
        holderType: "BRANCH_TRANSIT",
        holderBranchId: t.toBranchId,
        sourceType: "STOCK_TRANSFER",
        sourceId: t.id,
        staffId: t.sentById,
        note: t.notes ?? "From existing transfer record",
      });
    }

    // On consignment: every memo line with pieces still out.
    const memoLines = await db.brokerMemoItem.findMany({
      where: { businessId, memo: { status: { not: "RETURNED" } } },
      include: { memo: { include: { broker: { select: { id: true, name: true } } } } },
    });
    for (const line of memoLines) {
      const out = line.quantity - line.returnedQuantity;
      if (out <= 0 || !missing(line.inventoryItemId, "MEMO_OUT", line.memoId)) continue;
      rows.push({
        businessId,
        itemId: line.inventoryItemId,
        type: "MEMO_OUT",
        occurredAt: line.memo.issuedAt,
        holderType: "BROKER",
        holderName: line.memo.broker?.name ?? null,
        holderBrokerId: line.memo.broker?.id ?? null,
        quantity: out,
        amount: Math.round(line.valueEach * out * 100) / 100,
        sourceType: "BROKER_MEMO",
        sourceId: line.memoId,
        sourceRef: line.memo.memoNumber,
        staffId: line.memo.createdById,
        note: "From existing memo record",
      });
    }

    const openings = rows.filter((r) => r.type === "OPENING").length;
    console.log(
      `${business.name}: ${items.length} item(s) — ${openings} opening record(s), ${rows.length - openings} current-state movement(s) to add`,
    );
    grandTotal += rows.length;
    if (APPLY && rows.length > 0) {
      // Opening records first so each item's timeline starts with one even if
      // the two share a timestamp.
      await db.stockMovement.createMany({ data: rows });
    }
  }

  console.log(
    APPLY
      ? `Done — ${grandTotal} movement(s) written.`
      : `Dry run — ${grandTotal} movement(s) would be written. Run again with --apply to write them.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
