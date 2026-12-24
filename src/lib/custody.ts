import "server-only";
import type { ItemStatus, Prisma } from "@prisma/client";
import { db } from "./db";
import { round2 } from "./utils";
import { daysBetween, outFlag, parseScanInput, ITEM_STATUS_LABELS, type OutFlag } from "./custodyLabels";
import { memoOutstanding, OPEN_MEMO_STATUSES } from "./memoMath";

/**
 * "Where is it now?" — read side of stone custody.
 *
 * One source of truth: InventoryItem.status says WHERE an item is; the open
 * row behind that status (an in-transit StockTransfer, an outstanding memo
 * line, later an open recut job or lab trip) says WHO has it and since when.
 * Nothing here reads StockMovement to decide state — that table is history.
 */

export const CUSTODY_TABS = ["shop", "booths", "cutters", "labs", "consignment", "transit", "held"] as const;
export type CustodyTab = (typeof CUSTODY_TABS)[number];

export const CUSTODY_TAB_LABELS: Record<CustodyTab, string> = {
  shop: "In shop",
  booths: "At booths",
  cutters: "With cutters",
  labs: "At labs",
  consignment: "On consignment",
  transit: "In transit",
  held: "Held for others",
};

/**
 * Ownership is a second question next to location. The other tabs say
 * WHERE every stone physically is, whoever owns it. "Held for others" lists
 * the stones in our care that belong to a supplier (consignment in) — they
 * also appear under wherever they physically are, but their cost is never
 * part of our own stock value (see getCustodyTotals).
 */
export const HELD_STATUSES: ItemStatus[] = ["IN_STOCK", "RESERVED", "IN_REPAIR", "AT_LAB", "AT_BOOTH", "IN_TRANSIT", "WITH_CUTTER", "CONSIGNMENT"];

/** Statuses that count as physically in the shop (a reserved or in-repair piece is still on the premises). */
export const IN_SHOP_STATUSES: ItemStatus[] = ["IN_STOCK", "RESERVED", "IN_REPAIR"];

export type CustodyRow = {
  key: string;
  itemId: string;
  sku: string;
  name: string;
  gemstoneType: string | null;
  caratWeight: number | null;
  pieces: number;
  status: ItemStatus;
  branchName: string;
  holderName: string;
  /** Memo number, destination branch, … — the paperwork behind the holder. */
  reference: string | null;
  sentAt: Date | null;
  expectedBackAt: Date | null;
  daysOut: number | null;
  flag: OutFlag;
};

type ItemLite = {
  id: string;
  sku: string;
  name: string;
  gemstoneType: string | null;
  caratWeight: number | null;
  quantity: number;
  status: ItemStatus;
  branch: { name: string };
};

const ITEM_LITE = {
  id: true,
  sku: true,
  name: true,
  gemstoneType: true,
  caratWeight: true,
  quantity: true,
  status: true,
  branch: { select: { name: true } },
} satisfies Prisma.InventoryItemSelect;

function searchWhere(q: string | undefined): Prisma.InventoryItemWhereInput {
  if (!q) return {};
  return {
    OR: [
      { sku: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
      { gemstoneType: { contains: q, mode: "insensitive" } },
      { color: { contains: q, mode: "insensitive" } },
      { origin: { contains: q, mode: "insensitive" } },
      { treatment: { contains: q, mode: "insensitive" } },
    ],
  };
}

function row(
  item: ItemLite,
  holder: { name: string; reference?: string | null; sentAt?: Date | null; expectedBackAt?: Date | null; pieces?: number; key?: string },
): CustodyRow {
  const sentAt = holder.sentAt ?? null;
  return {
    key: holder.key ?? item.id,
    itemId: item.id,
    sku: item.sku,
    name: item.name,
    gemstoneType: item.gemstoneType,
    caratWeight: item.caratWeight,
    pieces: holder.pieces ?? item.quantity,
    status: item.status,
    branchName: item.branch.name,
    holderName: holder.name,
    reference: holder.reference ?? null,
    sentAt,
    expectedBackAt: holder.expectedBackAt ?? null,
    daysOut: sentAt ? daysBetween(sentAt) : null,
    flag: sentAt ? outFlag(sentAt, holder.expectedBackAt) : { level: "ok", text: "" },
  };
}

export const CUSTODY_PAGE_SIZE = 200;

/** Rows for one tab of the "Where is my stock" page. `branchId` narrows to one branch; stock is visible company-wide to every role, same as the Inventory list. */
export async function getCustodyRows(tab: CustodyTab, opts: { q?: string; branchId?: string } = {}): Promise<CustodyRow[]> {
  const branch = opts.branchId ? { branchId: opts.branchId } : {};
  const search = searchWhere(opts.q?.trim() || undefined);

  if (tab === "shop") {
    const items = await db.inventoryItem.findMany({
      where: { ...branch, ...search, status: { in: IN_SHOP_STATUSES }, quantity: { gt: 0 } },
      select: ITEM_LITE,
      orderBy: { sku: "asc" },
      take: CUSTODY_PAGE_SIZE,
    });
    return items.map((item) => row(item, { name: item.branch.name }));
  }

  if (tab === "held") {
    const held = await db.consignmentIn.findMany({
      where: { returnedAt: null, item: { ...branch, ...search, status: { in: HELD_STATUSES } } },
      include: { item: { select: ITEM_LITE }, supplier: { select: { name: true } } },
      orderBy: { receivedAt: "asc" },
      take: CUSTODY_PAGE_SIZE,
    });
    // Pieces of a held stone that are out on a memo are still held for its owner.
    const onMemo = await db.brokerMemoItem.findMany({
      where: { inventoryItemId: { in: held.map((c) => c.itemId) }, memo: { status: { in: OPEN_MEMO_STATUSES } } },
      select: { inventoryItemId: true, quantity: true, returnedQuantity: true, soldQuantity: true },
    });
    return held.map((c) => {
      const out = onMemo.filter((l) => l.inventoryItemId === c.itemId).reduce((n, l) => n + memoOutstanding(l), 0);
      return {
        ...row(c.item, {
          key: c.id,
          name: c.supplier.name,
          reference: out > 0 ? `${out} out on a memo` : c.item.status === "IN_STOCK" ? null : `Now: ${ITEM_STATUS_LABELS[c.item.status]}`,
          sentAt: c.receivedAt,
          expectedBackAt: c.returnBy,
          pieces: c.item.quantity + out,
        }),
        // Not "out": it is with us. The only flag worth raising is a return-by date that has passed.
        flag: c.returnBy && c.returnBy.getTime() < Date.now() ? { level: "overdue" as const, text: `Return was due ${daysBetween(c.returnBy)} day(s) ago` } : { level: "ok" as const, text: "" },
      };
    });
  }

  if (tab === "transit") {
    const transfers = await db.stockTransfer.findMany({
      where: { status: "IN_TRANSIT", inventoryItem: { ...search }, ...(opts.branchId ? { OR: [{ fromBranchId: opts.branchId }, { toBranchId: opts.branchId }] } : {}) },
      include: { inventoryItem: { select: ITEM_LITE }, toBranch: { select: { name: true } }, fromBranch: { select: { name: true } } },
      orderBy: { sentAt: "asc" },
      take: CUSTODY_PAGE_SIZE,
    });
    return transfers.map((t) =>
      row(t.inventoryItem, { key: t.id, name: `On the way to ${t.toBranch.name}`, reference: `From ${t.fromBranch.name}`, sentAt: t.sentAt }),
    );
  }

  if (tab === "consignment") {
    const lines = await db.brokerMemoItem.findMany({
      where: { memo: { status: { in: OPEN_MEMO_STATUSES }, ...branch }, inventoryItem: { ...search } },
      include: { inventoryItem: { select: ITEM_LITE }, memo: { include: { broker: { select: { name: true } }, customer: { select: { name: true } } } } },
      orderBy: { memo: { issuedAt: "asc" } },
      take: CUSTODY_PAGE_SIZE,
    });
    return lines
      .filter((l) => memoOutstanding(l) > 0)
      .map((l) =>
        row(l.inventoryItem, {
          key: l.id,
          name: l.memo.customer ? `${l.memo.customer.name} (buyer)` : l.memo.broker?.name ?? "—",
          reference: l.memo.memoNumber,
          sentAt: l.memo.issuedAt,
          expectedBackAt: l.memo.expectedReturnAt,
          pieces: memoOutstanding(l),
        }),
      );
  }

  if (tab === "booths") {
    const stones = await db.boothStone.findMany({
      where: { status: "OUT", inventoryItem: { ...branch, ...search } },
      include: { inventoryItem: { select: ITEM_LITE }, booth: { select: { name: true, place: true, endsOn: true } } },
      orderBy: { takenAt: "asc" },
      take: CUSTODY_PAGE_SIZE,
    });
    return stones.map((s) => row(s.inventoryItem, { key: s.id, name: s.booth.name, reference: s.booth.place, sentAt: s.takenAt, expectedBackAt: s.booth.endsOn }));
  }

  if (tab === "cutters") {
    // The open recut job says which cutter has the stone and since when.
    const jobs = await db.recutJob.findMany({
      where: { status: "OUT", item: { ...branch, ...search } },
      include: { item: { select: ITEM_LITE }, cutter: { select: { name: true } } },
      orderBy: { sentAt: "asc" },
      take: CUSTODY_PAGE_SIZE,
    });
    return jobs.map((j) =>
      row(j.item, { key: j.id, name: j.cutter.name, reference: j.jobNumber, sentAt: j.sentAt, expectedBackAt: j.expectedReturnAt }),
    );
  }

  // Labs: AT_LAB is shared by outside-lab trips (LabTrip) and the in-house GemLab flow.
  // An open LabTrip names the lab; otherwise the name the sending code wrote on its
  // SENT_TO_LAB movement is shown (display only — the status decides where the stone is).
  const items = await db.inventoryItem.findMany({
    where: { ...branch, ...search, status: "AT_LAB" },
    select: ITEM_LITE,
    orderBy: { updatedAt: "asc" },
    take: CUSTODY_PAGE_SIZE,
  });
  if (items.length === 0) return [];
  const ids = items.map((i) => i.id);
  const [trips, sends] = await Promise.all([
    db.labTrip.findMany({ where: { itemId: { in: ids }, status: "OUT" }, include: { lab: { select: { name: true } } } }),
    db.stockMovement.findMany({
      where: { itemId: { in: ids }, type: "SENT_TO_LAB" },
      select: { itemId: true, holderName: true, occurredAt: true, sourceRef: true },
      orderBy: { occurredAt: "desc" },
    }),
  ]);
  return items
    .map((item) => {
      const trip = trips.find((t) => t.itemId === item.id);
      if (trip) return row(item, { name: trip.lab.name, reference: trip.tripNumber, sentAt: trip.sentAt, expectedBackAt: trip.expectedReturnAt });
      const sent = sends.find((m) => m.itemId === item.id);
      return row(item, { name: sent?.holderName ?? "A lab", reference: sent?.sourceRef ?? null, sentAt: sent?.occurredAt ?? null });
    })
    .sort((a, b) => (a.sentAt?.getTime() ?? 0) - (b.sentAt?.getTime() ?? 0));
}

/** costValue: our OWN stock at cost for the location tabs; the agreed price owed if sold for "held". */
export type CustodyTotal = { pieces: number; carats: number; costValue: number };
export type CustodyTotals = Record<CustodyTab, CustodyTotal>;

type Valued = { quantity: number; caratWeight: number | null; costPrice: number; consignmentIn: { agreedPrice: number | null; returnedAt: Date | null } | null };

/** Pieces and carats count every stone physically there; value at cost counts only stones we own. */
function total(rows: Valued[]): CustodyTotal {
  return {
    pieces: rows.reduce((s, r) => s + r.quantity, 0),
    carats: round2(rows.reduce((s, r) => s + (r.caratWeight ?? 0) * r.quantity, 0)),
    costValue: round2(rows.filter((r) => !r.consignmentIn).reduce((s, r) => s + r.costPrice * r.quantity, 0)),
  };
}

function heldTotal(rows: Valued[]): CustodyTotal {
  const held = rows.filter((r) => r.consignmentIn && !r.consignmentIn.returnedAt);
  return {
    pieces: held.reduce((s, r) => s + r.quantity, 0),
    carats: round2(held.reduce((s, r) => s + (r.caratWeight ?? 0) * r.quantity, 0)),
    costValue: round2(held.reduce((s, r) => s + (r.consignmentIn?.agreedPrice ?? 0) * r.quantity, 0)),
  };
}

/**
 * Pieces, carats and value at cost per location. `scope` is the same Prisma
 * where-fragment the dashboard already uses (branchScope). costValue is always
 * computed here; whether it is SHOWN is the caller's canViewCost decision.
 */
export async function getCustodyTotals(scope: { branchId?: string } = {}): Promise<CustodyTotals> {
  const consignmentIn = { select: { agreedPrice: true, returnedAt: true } } as const;
  const valued = { quantity: true, caratWeight: true, costPrice: true, status: true, consignmentIn } as const;
  const [items, memoLines] = await Promise.all([
    db.inventoryItem.findMany({
      where: { ...scope, status: { in: [...IN_SHOP_STATUSES, "AT_BOOTH", "WITH_CUTTER", "AT_LAB", "IN_TRANSIT"] }, quantity: { gt: 0 } },
      select: valued,
    }),
    db.brokerMemoItem.findMany({
      where: { memo: { status: { in: OPEN_MEMO_STATUSES }, ...scope } },
      select: { quantity: true, returnedQuantity: true, soldQuantity: true, inventoryItem: { select: { caratWeight: true, costPrice: true, consignmentIn } } },
    }),
  ]);

  const by = (statuses: ItemStatus[]) => items.filter((i) => statuses.includes(i.status));
  const onMemo = memoLines.map((l) => ({ ...l.inventoryItem, quantity: memoOutstanding(l) })).filter((l) => l.quantity > 0);
  return {
    shop: total(by(IN_SHOP_STATUSES)),
    booths: total(by(["AT_BOOTH"])),
    cutters: total(by(["WITH_CUTTER"])),
    labs: total(by(["AT_LAB"])),
    transit: total(by(["IN_TRANSIT"])),
    consignment: total(onMemo),
    held: heldTotal([...items, ...onMemo]),
  };
}

export type ItemCustody = {
  /** Plain-words answer, e.g. "With broker Nimal Perera" or "In the shop — Main Branch". */
  summary: string;
  holderName: string | null;
  reference: string | null;
  sentAt: Date | null;
  expectedBackAt: Date | null;
  daysOut: number | null;
  flag: OutFlag;
  /** Other pieces of the same stock line that are out at the same time (a multi-quantity line partly on memo). */
  alsoOut: { holderName: string; pieces: number; reference: string | null; sentAt: Date }[];
};

/** The single clear answer for one item's page: where it is now, who has it, out since when. */
export async function getItemCustody(item: { id: string; status: ItemStatus; quantity: number; branch: { name: string } }): Promise<ItemCustody> {
  const none: Pick<ItemCustody, "reference" | "sentAt" | "expectedBackAt" | "daysOut" | "flag" | "alsoOut"> = {
    reference: null,
    sentAt: null,
    expectedBackAt: null,
    daysOut: null,
    flag: { level: "ok", text: "" },
    alsoOut: [],
  };
  const out = (holderName: string, summary: string, sentAt: Date, expectedBackAt: Date | null, reference: string | null): ItemCustody => ({
    summary,
    holderName,
    reference,
    sentAt,
    expectedBackAt,
    daysOut: daysBetween(sentAt),
    flag: outFlag(sentAt, expectedBackAt),
    alsoOut: [],
  });

  const memoLines = await db.brokerMemoItem.findMany({
    where: { inventoryItemId: item.id, memo: { status: { in: OPEN_MEMO_STATUSES } } },
    include: { memo: { include: { broker: { select: { name: true } }, customer: { select: { name: true } } } } },
    orderBy: { memo: { issuedAt: "asc" } },
  });
  const outstanding = memoLines
    .map((l) => ({ holderName: l.memo.customer ? `${l.memo.customer.name} (buyer)` : l.memo.broker?.name ?? "—", pieces: memoOutstanding(l), reference: l.memo.memoNumber, sentAt: l.memo.issuedAt, expectedBackAt: l.memo.expectedReturnAt }))
    .filter((l) => l.pieces > 0);

  switch (item.status) {
    case "IN_TRANSIT": {
      const transfer = await db.stockTransfer.findFirst({
        where: { inventoryItemId: item.id, status: "IN_TRANSIT" },
        include: { toBranch: { select: { name: true } }, fromBranch: { select: { name: true } } },
        orderBy: { sentAt: "desc" },
      });
      if (transfer) return out(transfer.toBranch.name, `In transit to ${transfer.toBranch.name}`, transfer.sentAt, null, `From ${transfer.fromBranch.name}`);
      return { summary: "In transit to another branch", holderName: null, ...none };
    }
    case "CONSIGNMENT": {
      const first = outstanding[0];
      if (first) {
        return { ...out(first.holderName, `On consignment with ${first.holderName}`, first.sentAt, first.expectedBackAt, first.reference), alsoOut: outstanding.slice(1) };
      }
      return { summary: "Out on consignment", holderName: null, ...none };
    }
    case "AT_BOOTH": {
      const at = await db.boothStone.findFirst({ where: { inventoryItemId: item.id, status: "OUT" }, include: { booth: { select: { name: true, place: true, endsOn: true } } }, orderBy: { takenAt: "desc" } });
      if (at) return out(at.booth.name, `At the booth ${at.booth.name}`, at.takenAt, at.booth.endsOn, at.booth.place);
      return { summary: "At a show booth", holderName: null, ...none };
    }
    case "WITH_CUTTER": {
      const job = await db.recutJob.findFirst({
        where: { itemId: item.id, status: "OUT" },
        include: { cutter: { select: { name: true } } },
        orderBy: { sentAt: "desc" },
      });
      if (job) return out(job.cutter.name, `With cutter ${job.cutter.name}`, job.sentAt, job.expectedReturnAt, job.jobNumber);
      return { summary: "With a cutter", holderName: null, ...none };
    }
    case "AT_LAB": {
      const trip = await db.labTrip.findFirst({
        where: { itemId: item.id, status: "OUT" },
        include: { lab: { select: { name: true } } },
        orderBy: { sentAt: "desc" },
      });
      if (trip) return out(trip.lab.name, `At lab ${trip.lab.name}`, trip.sentAt, trip.expectedReturnAt, trip.tripNumber);
      // Sent by another flow (in-house GemLab): show what its SENT_TO_LAB movement recorded.
      const sent = await db.stockMovement.findFirst({ where: { itemId: item.id, type: "SENT_TO_LAB" }, orderBy: { occurredAt: "desc" } });
      if (sent?.holderName) return out(sent.holderName, `At lab ${sent.holderName}`, sent.occurredAt, null, sent.sourceRef);
      return { summary: "At a lab", holderName: null, ...none };
    }
    case "SOLD": {
      const saleItem = await db.saleItem.findFirst({
        where: { inventoryItemId: item.id },
        include: { sale: { include: { customer: { select: { name: true } } } } },
        orderBy: { sale: { createdAt: "desc" } },
      });
      if (saleItem) {
        const buyer = saleItem.sale.customer?.name ?? "a walk-in customer";
        return { summary: `Sold to ${buyer}`, holderName: buyer, ...none, reference: saleItem.sale.invoiceNumber, sentAt: saleItem.sale.createdAt, alsoOut: outstanding };
      }
      return { summary: "Sold", holderName: null, ...none, alsoOut: outstanding };
    }
    case "RETURNED_TO_OWNER":
      return { summary: "Returned to its owner — no longer in stock", holderName: null, ...none };
    case "IN_REPAIR":
      return { summary: `In repair — ${item.branch.name}`, holderName: item.branch.name, ...none, alsoOut: outstanding };
    case "RESERVED":
      return { summary: `In the shop (reserved) — ${item.branch.name}`, holderName: item.branch.name, ...none, alsoOut: outstanding };
    default:
      return { summary: `In the shop — ${item.branch.name}`, holderName: item.branch.name, ...none, alsoOut: outstanding };
  }
}

/**
 * Resolves what was typed or scanned into the scan box to one inventory item:
 * a QR code (bare, or the tail of a scanned /q/{code} URL) pointing at a
 * PRODUCT, else an exact stock number. Returns null when nothing matches —
 * the page then falls back to an ordinary text search, never an error.
 */
export async function resolveScan(raw: string): Promise<{ itemId: string } | null> {
  const { qrCode, sku } = parseScanInput(raw);
  if (!sku) return null;

  if (qrCode) {
    const qr = await db.qRCode.findFirst({
      where: { code: { equals: qrCode, mode: "insensitive" }, targetType: "PRODUCT", targetId: { not: null } },
      select: { targetId: true },
    });
    if (qr?.targetId) {
      const item = await db.inventoryItem.findFirst({ where: { id: qr.targetId }, select: { id: true } });
      if (item) return { itemId: item.id };
    }
  }

  const bySku = await db.inventoryItem.findFirst({ where: { sku: { equals: sku, mode: "insensitive" } }, select: { id: true } });
  return bySku ? { itemId: bySku.id } : null;
}
