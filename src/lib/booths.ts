import "server-only";
import { db, type TxClient } from "./db";
import type { SessionPayload } from "./auth";
import { branchScope } from "./rbac";
import { recordMovements } from "./stockMovements";
import { requireCurrentBusinessId } from "./tenantContext";
import { CustodyError } from "./custodyJobs";
import { memoOutstanding, OPEN_MEMO_STATUSES } from "./memoMath";

/**
 * Show booths: stones taken from one branch to a gem or jewellery show, sold
 * there, and brought back. InventoryItem.status (AT_BOOTH) says where a stone
 * is; its BoothStone row says which booth.
 *
 * While a stone is AT_BOOTH the office can't sell, transfer or send it, and
 * it is off the shop, marketplace and trade pages, exactly like a stone at a
 * lab. Only createBoothSale can sell it.
 */

export const MAX_STONES_AT_ONCE = 300;

/** The booth, only while it is open and only for someone who works in its branch (or company-wide). */
export function openBoothFor(session: SessionPayload, boothId: string) {
  return db.booth.findFirst({ where: { id: boothId, closedAt: null, ...branchScope(session) } });
}

type OpenBooth = { id: string; name: string; branchId: string };

function chosen(itemIds: string[]) {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) throw new CustodyError("Choose at least one stone.");
  if (ids.length > MAX_STONES_AT_ONCE) throw new CustodyError(`Up to ${MAX_STONES_AT_ONCE} stones at a time. Take the rest in a second go.`);
  return ids;
}

const names = (skus: string[]) => skus.slice(0, 5).join(", ") + (skus.length > 5 ? ` and ${skus.length - 5} more` : "");

/** All pieces of each stock number go to the booth together. */
export async function takeToBooth(session: SessionPayload, booth: OpenBooth, itemIds: string[]) {
  const ids = chosen(itemIds);
  const businessId = await requireCurrentBusinessId();
  const [items, pendingEdits, memoLines, before, soldHere] = await Promise.all([
    db.inventoryItem.findMany({ where: { id: { in: ids }, branchId: booth.branchId }, select: { id: true, sku: true, status: true, quantity: true } }),
    db.editRequest.findMany({ where: { entityType: "INVENTORY", entityId: { in: ids }, status: "PENDING" }, select: { entityId: true } }),
    db.brokerMemoItem.findMany({
      where: { inventoryItemId: { in: ids }, memo: { status: { in: OPEN_MEMO_STATUSES } } },
      select: { inventoryItemId: true, quantity: true, returnedQuantity: true, soldQuantity: true },
    }),
    db.boothStone.findMany({ where: { boothId: booth.id, inventoryItemId: { in: ids } }, select: { inventoryItemId: true } }),
    db.saleItem.findMany({ where: { inventoryItemId: { in: ids }, sale: { boothId: booth.id } }, select: { inventoryItemId: true, quantity: true } }),
  ]);

  const sku = (test: (item: (typeof items)[number]) => boolean) => items.filter(test).map((i) => i.sku);
  const gone = sku((i) => i.status !== "IN_STOCK" || i.quantity < 1);
  if (items.length !== ids.length) throw new CustodyError("One of these stones isn't in this branch any more. Refresh the page and choose again.");
  if (gone.length) throw new CustodyError(`Not in the shop right now: ${names(gone)}. Untick and try again.`);
  // Approving an old edit later would put the old status back over "at a booth".
  const editing = sku((i) => pendingEdits.some((e) => e.entityId === i.id));
  if (editing.length) throw new CustodyError(`Waiting for an edit to be approved: ${names(editing)}. Approve or reject it first (Edit requests).`);
  const split = sku((i) => memoLines.some((l) => l.inventoryItemId === i.id && memoOutstanding(l) > 0));
  if (split.length) throw new CustodyError(`Some pieces are out on a memo: ${names(split)}. Settle the memo first.`);

  await db.$transaction(async (tx) => {
    const moved = await tx.inventoryItem.updateMany({
      where: { id: { in: ids }, branchId: booth.branchId, status: "IN_STOCK", quantity: { gt: 0 } },
      data: { status: "AT_BOOTH" },
    });
    if (moved.count !== ids.length) throw new CustodyError("One of these stones was just sold or moved by someone else. Refresh the page and choose again.");
    // Locks the booth against being closed while stones are on their way to it.
    const open = await tx.booth.updateMany({ where: { id: booth.id, closedAt: null }, data: { closedAt: null } });
    if (open.count !== 1) throw new CustodyError("This booth was just closed.");

    const takenAt = new Date();
    const pieces = (item: (typeof items)[number]) =>
      item.quantity + soldHere.filter((s) => s.inventoryItemId === item.id).reduce((n, s) => n + s.quantity, 0);
    const known = new Set(before.map((b) => b.inventoryItemId));
    await tx.boothStone.createMany({
      data: items.filter((i) => !known.has(i.id)).map((i) => ({ businessId, boothId: booth.id, inventoryItemId: i.id, quantity: i.quantity, takenAt })),
    });
    for (const item of items.filter((i) => known.has(i.id))) {
      await tx.boothStone.updateMany({
        where: { boothId: booth.id, inventoryItemId: item.id },
        data: { status: "OUT", quantity: pieces(item), takenAt, returnedAt: null },
      });
    }
    await recordMovements(
      tx,
      items.map((item) => ({
        itemId: item.id,
        type: "SENT_TO_BOOTH" as const,
        holder: { type: "BOOTH" as const, name: booth.name, branchId: booth.branchId },
        occurredAt: takenAt,
        quantity: item.quantity,
        source: { type: "BOOTH", id: booth.id, ref: booth.name },
        staffId: session.staffId,
      })),
    );
  });
  return items.length;
}

/** Counted back in: in the shop again, and for sale there. */
export async function bringBackFromBooth(session: SessionPayload, booth: OpenBooth, itemIds: string[]) {
  const ids = chosen(itemIds);
  const items = await db.inventoryItem.findMany({
    where: { id: { in: ids }, status: "AT_BOOTH", boothStones: { some: { boothId: booth.id, status: "OUT" } } },
    select: { id: true, quantity: true },
  });
  const changed = "One of these stones was just sold or already brought back. Refresh the page and count again.";
  if (items.length !== ids.length) throw new CustodyError(changed);

  await db.$transaction(async (tx) => {
    const returnedAt = new Date();
    const lines = await tx.boothStone.updateMany({ where: { boothId: booth.id, inventoryItemId: { in: ids }, status: "OUT" }, data: { status: "RETURNED", returnedAt } });
    const moved = await tx.inventoryItem.updateMany({ where: { id: { in: ids }, status: "AT_BOOTH" }, data: { status: "IN_STOCK" } });
    if (lines.count !== ids.length || moved.count !== ids.length) throw new CustodyError(changed);
    await recordMovements(
      tx,
      items.map((item) => ({
        itemId: item.id,
        type: "BACK_FROM_BOOTH" as const,
        holder: { type: "SHOP" as const, branchId: booth.branchId },
        occurredAt: returnedAt,
        quantity: item.quantity,
        source: { type: "BOOTH", id: booth.id, ref: booth.name },
        staffId: session.staffId,
      })),
    );
  });
  return items.length;
}

/** The last piece went at the booth. Part of the sale's own transaction. */
export async function markSoldAtBooth(tx: TxClient, boothId: string, itemId: string) {
  await tx.boothStone.updateMany({ where: { boothId, inventoryItemId: itemId, status: "OUT" }, data: { status: "SOLD" } });
}

/**
 * A booth sale is voided. While the booth is open the pieces go back on its
 * table; returns null when they belong in the shop instead (the booth has
 * closed, or the stone was already brought back), and the caller restocks them.
 */
export async function putBackAtBooth(tx: TxClient, boothId: string, itemId: string, quantity: number) {
  const line = await tx.boothStone.findFirst({ where: { boothId, inventoryItemId: itemId }, include: { booth: true } });
  if (!line) return null;
  if (!line.booth.closedAt && line.status !== "RETURNED") {
    const back = await tx.inventoryItem.updateMany({
      where: { id: itemId, status: { in: ["AT_BOOTH", "SOLD"] } },
      data: { quantity: { increment: quantity }, status: "AT_BOOTH" },
    });
    if (back.count === 1) {
      await tx.boothStone.update({ where: { id: line.id }, data: { status: "OUT" } });
      return line.booth;
    }
  }
  if (line.status === "SOLD") await tx.boothStone.update({ where: { id: line.id }, data: { status: "RETURNED", returnedAt: new Date() } });
  return null;
}

/** Every QR code that opens one of these stones (its own label, and any older one made by hand), so a scan can be matched on the phone. */
export async function scanCodesFor(itemIds: string[]): Promise<Map<string, string[]>> {
  const codes = new Map<string, string[]>();
  if (itemIds.length === 0) return codes;
  const rows = await db.qRCode.findMany({ where: { targetType: "PRODUCT", targetId: { in: itemIds } }, select: { code: true, targetId: true } });
  for (const { code, targetId } of rows) codes.set(targetId!, [...(codes.get(targetId!) ?? []), code]);
  return codes;
}
