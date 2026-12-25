import "server-only";
import type { NecklaceName } from "@prisma/client";
import type { ActiveSession } from "./auth";
import { db } from "./db";
import { formatMm } from "./nameNecklace";
import type { NecklaceLists, NecklaceOrder, NecklaceRow } from "./necklaceSheet";
import { ordersTheyCanOpen } from "./orderAccess";

/** How many printed ones the page shows, newest first. Older ones stay in the database. */
const SHOW_PRINTED = 60;

const toRow = (n: NecklaceName): NecklaceRow => ({
  id: n.id, name: n.name, design: n.design, widthMm: formatMm(n.widthMm), making: n.making === "engraving" ? "engraving" : "crafting", note: n.note, orderId: n.orderId,
});

const ORDER = { id: true, orderNumber: true, productOrService: true, customer: { select: { name: true } } } as const;
const toOrder = (o: { id: string; orderNumber: string; productOrService: string; customer: { name: string } | null }): NecklaceOrder => ({
  id: o.id, number: o.orderNumber, label: [o.customer?.name, o.productOrService, o.orderNumber].filter(Boolean).join(", "), open: true,
});

/** Orders still being worked on that this person may put a necklace to, newest first. */
export async function ordersForNecklaces(session: ActiveSession): Promise<NecklaceOrder[]> {
  const theirs = await ordersTheyCanOpen(session);
  if (!theirs) return [];
  return (await db.order.findMany({ where: { AND: [theirs, { status: { notIn: ["DISPATCHED", "DELIVERED", "COMPLETED", "CANCELLED"] } }] }, select: ORDER, orderBy: { createdAt: "desc" }, take: 200 })).map(toOrder);
}

/** The signed-in business's list, the same for everyone in it. Only what is said about an order depends on who asks. */
export async function necklaceLists(session: ActiveSession): Promise<NecklaceLists> {
  const [rows, printed] = await Promise.all([
    db.necklaceName.findMany({ where: { printedAt: null }, orderBy: [{ listedAt: "asc" }, { id: "asc" }] }),
    db.necklaceName.findMany({ where: { printedAt: { not: null } }, orderBy: [{ printedAt: "desc" }, { listedAt: "asc" }], take: SHOW_PRINTED }),
  ]);
  const ids = [...new Set([...rows, ...printed].flatMap((n) => n.orderId ?? []))];
  const theirs = await ordersTheyCanOpen(session);
  const [all, open] = ids.length === 0 || !theirs ? [[], []] : await Promise.all([
    db.order.findMany({ where: { id: { in: ids } }, select: { id: true, orderNumber: true } }),
    db.order.findMany({ where: { AND: [theirs, { id: { in: ids } }] }, select: ORDER }),
  ]);
  const known = new Map(open.map((o) => [o.id, toOrder(o)]));
  const orders = all.map((o) => known.get(o.id) ?? { id: o.id, number: o.orderNumber, label: o.orderNumber, open: false });
  return { rows: rows.map(toRow), printed: printed.map(toRow), orders };
}
