import {
  Flag,
  Plus,
  Receipt,
  ArrowCounterClockwise,
  Handshake,
  Truck,
  Storefront,
  Wrench,
  ArrowsLeftRight,
  Scissors,
  Flask,
  CheckCircle,
  Clock,
  WarningCircle,
  Package,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { ItemStatus, StockMovementType } from "@prisma/client";
import { ITEM_STATUS_BADGE, ITEM_STATUS_LABELS, MOVEMENT_ICON, type OutFlag } from "@/lib/custodyLabels";

const ICONS: Record<string, Icon> = {
  flag: Flag,
  plus: Plus,
  receipt: Receipt,
  undo: ArrowCounterClockwise,
  handshake: Handshake,
  truck: Truck,
  storefront: Storefront,
  wrench: Wrench,
  swap: ArrowsLeftRight,
  cut: Scissors,
  lab: Flask,
};

/** Decorative: always rendered next to the movement's text label, never instead of it. */
export function MovementIcon({ type, size = 16 }: { type: StockMovementType; size?: number }) {
  const Glyph = ICONS[MOVEMENT_ICON[type]] ?? Package;
  return <Glyph size={size} aria-hidden="true" />;
}

const STATUS_ICONS: Record<ItemStatus, Icon> = {
  IN_STOCK: CheckCircle,
  RESERVED: Clock,
  SOLD: Receipt,
  IN_REPAIR: Wrench,
  CONSIGNMENT: Handshake,
  IN_TRANSIT: Truck,
  WITH_CUTTER: Scissors,
  AT_LAB: Flask,
  RETURNED_TO_OWNER: ArrowCounterClockwise,
};

/** An item status as icon + words — the colour is decoration, the text carries the meaning. */
export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  const Glyph = STATUS_ICONS[status];
  return (
    <span className={`badge whitespace-nowrap ${ITEM_STATUS_BADGE[status]}`}>
      <Glyph size={13} weight="bold" aria-hidden="true" />
      {ITEM_STATUS_LABELS[status]}
    </span>
  );
}

/** "Overdue by 4 days" / "Long outstanding — 41 days", with a warning icon. Renders nothing when there is nothing to flag. */
export function OutFlagBadge({ flag }: { flag: OutFlag }) {
  if (flag.level === "ok") return null;
  return (
    <span className={`badge whitespace-nowrap ${flag.level === "overdue" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>
      <WarningCircle size={13} weight="bold" aria-hidden="true" />
      {flag.text}
    </span>
  );
}
