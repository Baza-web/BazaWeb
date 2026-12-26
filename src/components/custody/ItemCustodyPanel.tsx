import Link from "next/link";
import type { ItemStatus } from "@prisma/client";
import { MapPin, ClockCounterClockwise } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import type { ActiveSession } from "@/lib/auth";
import { canViewCost, canViewSellingPrice } from "@/lib/rbac";
import { getItemCustody } from "@/lib/custody";
import { HOLDER_LABELS, MOVEMENT_LABELS, daysOutPhrase, formatCarats } from "@/lib/custodyLabels";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { ItemStatusBadge, MovementIcon, OutFlagBadge } from "./MovementIcon";
import { ItemCustodyActions } from "./ItemCustodyActions";
import { ItemConsignmentIn } from "./ItemConsignmentIn";

/**
 * The custody block of an item's page: one clear "where is it now" answer and
 * the full movement timeline underneath. Visible to anyone who can open the
 * item (stock is viewable company-wide); money on a movement follows the
 * usual tiers — cost-side amounts for canViewCost, sale/memo values for
 * canViewSellingPrice.
 */
export async function ItemCustodyPanel({
  item,
  session,
  wide,
}: {
  /** No photo beside it: takes both columns of the item's page. */
  wide: boolean;
  item: {
    id: string;
    sku: string;
    status: ItemStatus;
    quantity: number;
    branchId: string;
    caratWeight: number | null;
    costPrice: number;
    branch: { name: string };
  };
  session: ActiveSession;
}) {
  const [custody, movements] = await Promise.all([
    getItemCustody(item),
    db.stockMovement.findMany({
      where: { itemId: item.id },
      include: { staff: { select: { name: true } }, holderBranch: { select: { name: true } } },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 200,
    }),
  ]);
  const showCost = canViewCost(session.roles);
  const showSelling = canViewSellingPrice(session.roles);

  return (
    <>
      <section className={`card min-w-0 md:order-2 ${wide ? "md:col-span-2" : ""}`} aria-labelledby="custody-now">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="custody-now" className="flex items-center gap-2 text-xs font-medium text-stone-500">
              <MapPin size={14} aria-hidden="true" />
              Where is it now
            </h2>
            <p className="mt-1 text-lg font-semibold text-ink-900">{custody.summary}</p>
            {custody.sentAt && (
              <p className="mt-0.5 text-sm text-stone-600">
                {item.status === "SOLD" ? "On" : "Out since"} {formatDate(custody.sentAt)}
                {item.status !== "SOLD" && custody.daysOut !== null && <> · {daysOutPhrase(custody.daysOut)}</>}
                {custody.reference && <> · {custody.reference}</>}
              </p>
            )}
            {custody.expectedBackAt && item.status !== "SOLD" && (
              <p className="text-sm text-stone-600">Expected back {formatDate(custody.expectedBackAt)}</p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <ItemStatusBadge status={item.status} />
            <OutFlagBadge flag={custody.flag} />
          </div>
        </div>
        {custody.alsoOut.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-stone-100 pt-3 text-sm text-stone-600">
            {custody.alsoOut.map((o) => (
              <li key={`${o.reference}-${o.holderName}`}>
                {o.pieces} more on consignment with <span className="font-medium text-ink-900">{o.holderName}</span> since{" "}
                {formatDate(o.sentAt)}
                {o.reference && <> · {o.reference}</>}
              </li>
            ))}
          </ul>
        )}
        <ItemCustodyActions item={item} session={session} />
        <ItemConsignmentIn item={item} session={session} />
        <p className="mt-3 text-xs print:hidden">
          <Link href="/inventory/where" className="font-medium text-brand-700 hover:underline">
            See where all stock is →
          </Link>
        </p>
      </section>

      <section className="card min-w-0 md:order-4" aria-labelledby="custody-movements">
        <h2 id="custody-movements" className="mb-3 flex items-center gap-2 text-sm font-medium">
          <ClockCounterClockwise size={16} aria-hidden="true" />
          Movements
        </h2>
        {movements.length === 0 ? (
          <p className="text-sm text-stone-500">
            No movements recorded yet. Every sale, transfer, memo and trip to a cutter or lab will appear here from now on.
          </p>
        ) : (
          <ol className="relative space-y-4 border-l border-stone-200 pl-6">
            {movements.map((m) => {
              const holder =
                m.holderType === "SHOP"
                  ? m.holderBranch?.name
                    ? `In the shop — ${m.holderBranch.name}`
                    : "In the shop"
                  : m.holderType === "BRANCH_TRANSIT"
                    ? `On the way to ${m.holderBranch?.name ?? "another branch"}`
                    : m.holderName
                      ? `${HOLDER_LABELS[m.holderType]}: ${m.holderName}`
                      : HOLDER_LABELS[m.holderType];
              const showAmount = m.amount !== null && (m.amountIsCost ? showCost : showSelling);
              const details = [
                holder,
                m.quantity !== null && m.quantity !== 1 ? `${m.quantity} pcs` : null,
                m.caratBefore !== null && m.caratAfter !== null && m.caratBefore !== m.caratAfter
                  ? `${formatCarats(m.caratBefore)} → ${formatCarats(m.caratAfter)}`
                  : m.caratAfter !== null && m.caratBefore === null
                    ? formatCarats(m.caratAfter)
                    : null,
                showAmount ? formatMoney(m.amount!, session.currency) : null,
                m.sourceRef,
              ].filter(Boolean);
              return (
                <li key={m.id} className="relative">
                  <span className="absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full border border-stone-200 bg-white text-brand-700">
                    <MovementIcon type={m.type} size={14} />
                  </span>
                  <p className="text-sm font-medium text-ink-900">{MOVEMENT_LABELS[m.type]}</p>
                  <p className="text-sm text-stone-600">{details.join(" · ")}</p>
                  {m.note && <p className="text-sm text-stone-500">{m.note}</p>}
                  <p className="mt-0.5 text-xs text-stone-500">
                    <time dateTime={m.occurredAt.toISOString()}>{formatDateTime(m.occurredAt)}</time> ·{" "}
                    {m.staff ? `Recorded by ${m.staff.name}` : "Recorded by the system"}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}
