import type { ItemStatus, StockHolderType, StockMovementType } from "@prisma/client";

/**
 * Pure labels and small helpers for stone custody — deliberately free of any
 * "server-only" import so server pages, client components and standalone
 * scripts (the backfill, unit tests) can all share one vocabulary.
 */

/** The one place an ItemStatus becomes words. Every status is shown as text (plus an icon), never as colour alone. */
export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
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

/** None of them blue: blue is what can be pressed. */
export const ITEM_STATUS_BADGE: Record<ItemStatus, string> = {
  IN_STOCK: "bg-green-100 text-green-800",
  RESERVED: "bg-amber-100 text-amber-800",
  SOLD: "bg-stone-200 text-stone-700",
  IN_REPAIR: "bg-lime-100 text-lime-900",
  CONSIGNMENT: "bg-purple-100 text-purple-800",
  IN_TRANSIT: "bg-orange-100 text-orange-800",
  WITH_CUTTER: "bg-fuchsia-100 text-fuchsia-800",
  AT_LAB: "bg-teal-100 text-teal-800",
  AT_BOOTH: "bg-pink-100 text-pink-800",
  RETURNED_TO_OWNER: "bg-stone-200 text-stone-700",
};

/** Statuses that mean the stone is physically outside the shop with someone else. */
export const OUT_OF_SHOP_STATUSES: ItemStatus[] = ["WITH_CUTTER", "AT_LAB", "AT_BOOTH", "IN_TRANSIT", "CONSIGNMENT"];

/** Statuses set only by a custody flow (send/receive, transfer, return to owner) — never pickable in the manual status form. */
export const FLOW_MANAGED_STATUSES: ItemStatus[] = ["IN_TRANSIT", "WITH_CUTTER", "AT_LAB", "AT_BOOTH", "RETURNED_TO_OWNER"];

export const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  OPENING: "Opening record",
  CREATED: "Added to stock",
  SOLD: "Sold",
  SALE_VOIDED: "Sale voided — back in stock",
  MEMO_OUT: "Out on consignment",
  MEMO_RETURNED: "Returned from consignment",
  MEMO_SOLD: "Sold on consignment",
  TRANSFER_SENT: "Sent to another branch",
  TRANSFER_RECEIVED: "Received at branch",
  TRANSFER_CANCELLED: "Branch transfer cancelled",
  REPAIR_IN: "Repair order opened",
  REPAIR_OUT: "Repair order closed",
  STATUS_CHANGED: "Status changed",
  SENT_TO_CUTTER: "Sent to cutter",
  BACK_FROM_CUTTER: "Back from cutter",
  CUTTER_CANCELLED: "Recut cancelled — returned unchanged",
  SENT_TO_LAB: "Sent to lab",
  BACK_FROM_LAB: "Back from lab",
  LAB_CANCELLED: "Lab trip cancelled",
  CONSIGNED_IN: "Received on consignment from supplier",
  RETURNED_TO_OWNER: "Returned to its owner",
  SENT_TO_BOOTH: "Taken to a booth",
  BACK_FROM_BOOTH: "Back from a booth",
  ADJUSTMENT: "Adjustment",
};

/** Key into the icon map in components/custody/MovementIcon.tsx. */
export const MOVEMENT_ICON: Record<StockMovementType, string> = {
  OPENING: "flag",
  CREATED: "plus",
  SOLD: "receipt",
  SALE_VOIDED: "undo",
  MEMO_OUT: "handshake",
  MEMO_RETURNED: "undo",
  MEMO_SOLD: "receipt",
  TRANSFER_SENT: "truck",
  TRANSFER_RECEIVED: "storefront",
  TRANSFER_CANCELLED: "undo",
  REPAIR_IN: "wrench",
  REPAIR_OUT: "wrench",
  STATUS_CHANGED: "swap",
  SENT_TO_CUTTER: "cut",
  BACK_FROM_CUTTER: "storefront",
  CUTTER_CANCELLED: "undo",
  SENT_TO_LAB: "lab",
  BACK_FROM_LAB: "storefront",
  LAB_CANCELLED: "undo",
  CONSIGNED_IN: "handshake",
  RETURNED_TO_OWNER: "undo",
  SENT_TO_BOOTH: "booth",
  BACK_FROM_BOOTH: "storefront",
  ADJUSTMENT: "swap",
};

export const HOLDER_LABELS: Record<StockHolderType, string> = {
  SHOP: "In the shop",
  CUTTER: "Cutter",
  LAB: "Lab",
  BROKER: "Broker",
  BUYER: "Buyer",
  CUSTOMER: "Customer",
  BRANCH_TRANSIT: "In transit to branch",
  REPAIR: "Repair",
  SUPPLIER: "Supplier",
  BOOTH: "Booth",
};

/** Calendar days between two instants in the business's time zone, never negative: sent last night is 1 day today. */
export function daysBetween(from: Date | string, to: Date | string = new Date()): number {
  const day = (d: Date | string) => Date.parse(dayInputValue(new Date(d)));
  return Math.max(0, Math.round((day(to) - day(from)) / 86_400_000));
}

/** A stone out this long with nobody expecting it back by a date gets flagged as long outstanding. */
export const LONG_OUT_DAYS = 30;

export type OutFlag = { level: "overdue" | "long" | "ok"; text: string };

/** Words for how long something has been out — the flag is always text, the colour around it is decoration only. */
export function outFlag(sentAt: Date | string, expectedBackAt?: Date | string | null, now: Date = new Date()): OutFlag {
  const days = daysBetween(sentAt, now);
  if (expectedBackAt && new Date(expectedBackAt).getTime() < now.getTime()) {
    const late = daysBetween(expectedBackAt, now);
    return { level: "overdue", text: late === 0 ? "Due back today" : `Overdue by ${late} day${late === 1 ? "" : "s"}` };
  }
  if (!expectedBackAt && days >= LONG_OUT_DAYS) return { level: "long", text: `Long outstanding — ${days} days` };
  return { level: "ok", text: "" };
}

export function daysOutText(days: number): string {
  if (days === 0) return "Today";
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** The same, inside a sentence: "sent today", "12 days out". */
export function daysOutPhrase(days: number): string {
  return days === 0 ? "sent today" : `${daysOutText(days)} out`;
}

/**
 * What a barcode/QR scanner (or a person) typed into the scan box, reduced to
 * the two things worth looking up: a QR code (from a full scanned URL ending
 * in /q/{code}, or a bare 8-character code) and the raw text as a possible SKU.
 */
export function parseScanInput(raw: string): { qrCode: string | null; sku: string } {
  const text = raw.trim();
  const fromUrl = text.match(/\/q\/([A-Za-z0-9_-]{4,32})\/?(?:[?#].*)?$/);
  if (fromUrl) return { qrCode: fromUrl[1], sku: text };
  if (/^[A-Za-z0-9]{8}$/.test(text)) return { qrCode: text, sku: text };
  return { qrCode: null, sku: text };
}

/** Carat figures are shown to 2 decimals without trailing noise (1.5 → "1.5", 2.345 → "2.35"). */
export function formatCarats(ct: number | null | undefined): string {
  if (ct === null || ct === undefined) return "—";
  return `${Math.round(ct * 100) / 100} ct`;
}

const TIME_ZONE = process.env.NEXT_PUBLIC_TIMEZONE || "Asia/Colombo";

/** A date as the YYYY-MM-DD a <input type="date"> expects, in the business's time zone (today by default). */
export function dayInputValue(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
