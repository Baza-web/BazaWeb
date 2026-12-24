import {
  Flag,
  Plus,
  Receipt,
  ArrowCounterClockwise,
  Handshake,
  Truck,
  Storefront,
  Tent,
  Wrench,
  ArrowsLeftRight,
  Scissors,
  Flask,
  CheckCircle,
  Clock,
  WarningCircle,
  Package,
  XCircle,
  HourglassMedium,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { CustodyJobStatus, ItemStatus, StockMovementType } from "@prisma/client";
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
  booth: Tent,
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
  AT_BOOTH: Tent,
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

const JOB_STATUS: Record<CustodyJobStatus, { icon: Icon; className: string }> = {
  OUT: { icon: HourglassMedium, className: "bg-amber-100 text-amber-800" },
  RECEIVED: { icon: CheckCircle, className: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { icon: XCircle, className: "bg-stone-100 text-stone-700" },
};

/** A recut job / lab trip status as icon + words. `outLabel` names where the stone is while it is out. */
export function JobStatusBadge({ status, outLabel }: { status: CustodyJobStatus; outLabel: string }) {
  const { icon: Glyph, className } = JOB_STATUS[status];
  return (
    <span className={`badge whitespace-nowrap ${className}`}>
      <Glyph size={13} weight="bold" aria-hidden="true" />
      {status === "OUT" ? outLabel : status === "RECEIVED" ? "Received back" : "Cancelled"}
    </span>
  );
}

/** Fee state in words: not entered yet / no fee / paid / unpaid. Only ever rendered for people who may see costs. */
export function FeeStateBadge({ fee, paid }: { fee: number | null; paid: boolean }) {
  if (fee === null) {
    return (
      <span className="badge whitespace-nowrap bg-amber-100 text-amber-800">
        <WarningCircle size={13} weight="bold" aria-hidden="true" />
        Fee to be entered
      </span>
    );
  }
  if (fee === 0) return <span className="badge whitespace-nowrap bg-stone-100 text-stone-700">No fee</span>;
  return paid ? (
    <span className="badge whitespace-nowrap bg-emerald-100 text-emerald-800">
      <CheckCircle size={13} weight="bold" aria-hidden="true" />
      Fee paid
    </span>
  ) : (
    <span className="badge whitespace-nowrap bg-red-100 text-red-800">
      <WarningCircle size={13} weight="bold" aria-hidden="true" />
      Fee unpaid
    </span>
  );
}
