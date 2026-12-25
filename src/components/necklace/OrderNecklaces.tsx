import Link from "next/link";
import type { ActiveSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { NECKLACE_MAKING, designFor, formatMm, necklaceHeightMm, necklaceWidthMm, type NecklaceMaking } from "@/lib/nameNecklace";
import { drawNecklaceDesign } from "@/lib/nameNecklaceOutlines";
import { canUseNameNecklaces } from "@/lib/rbac";
import { canOpen } from "@/lib/tools";
import { formatDate } from "@/lib/utils";
import { AddOrderNecklaces } from "./AddOrderNecklaces";

/**
 * The name necklaces of one order, for whoever may open the order: the name,
 * the design the customer chose and its size. Changing them happens on the
 * shop's one necklace list.
 */
export async function OrderNecklaces({ orderId, session }: { orderId: string; session: ActiveSession }) {
  const canChange = canUseNameNecklaces(session.roles) && canOpen(session.tools, "/name-necklaces");
  const necklaces = await db.necklaceName.findMany({ where: { orderId }, orderBy: [{ listedAt: "asc" }, { id: "asc" }] });
  if (necklaces.length === 0) {
    return canChange ? (
      <details className="card">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium text-ink-900">Is this a name necklace? Add the name</summary>
        <div className="mt-2"><AddOrderNecklaces orderId={orderId} /></div>
      </details>
    ) : null;
  }

  return (
    <section className="card space-y-4" aria-labelledby="order-necklaces">
      <h2 id="order-necklaces" className="section-title">{necklaces.length === 1 ? "Name necklace" : `${necklaces.length} name necklaces`}</h2>
      <ul className="space-y-3">
        {necklaces.map((n) => {
          const making: NecklaceMaking = n.making === "engraving" ? "engraving" : "crafting";
          const drawn = n.design ? drawNecklaceDesign(n.name, n.design) : null;
          const design = drawn?.path ? designFor(drawn, making) : null;
          const width = design ? necklaceWidthMm(design, "width", n.widthMm) : null;
          const state = n.printedAt
            ? { text: `Printed ${formatDate(n.printedAt)}`, look: "bg-green-100 text-green-800" }
            : design
              ? { text: "Design chosen, not printed yet", look: "bg-blue-100 text-blue-800" }
              : { text: "Waiting for the customer's choice", look: "bg-amber-100 text-amber-800" };
          return (
            <li key={n.id} aria-label={n.name} className="grid gap-4 rounded-lg border border-stone-200 p-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
              <div className="flex h-28 items-center justify-center rounded-lg border border-stone-200 bg-white p-3 text-center text-sm text-stone-600">
                {design ? (
                  <svg viewBox={`0 0 ${design.width} ${design.height}`} className="h-full w-full text-ink-900" role="img" aria-label={`Design ${n.design} for ${n.name}`}>
                    <path d={design.path} fillRule="evenodd" fill="currentColor" />
                  </svg>
                ) : (
                  "No design yet"
                )}
              </div>
              <div className="space-y-2">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words text-base font-semibold text-ink-900">{n.name}</span>
                  <span className={`badge ${state.look}`}>{state.text}</span>
                </p>
                {design && width && (
                  <p className="text-sm tabular-nums text-ink-900">
                    Design {design.number} ({design.fontName}), {formatMm(width)} x {formatMm(necklaceHeightMm(design, width))} mm
                  </p>
                )}
                <p className="text-sm text-stone-600">{NECKLACE_MAKING[making].onSheet}{n.note.trim() && ` · ${n.note.trim()}`}</p>
                {canChange && (
                  <div className="flex flex-wrap gap-2">
                    {!n.printedAt && (
                      <Link href={`/name-necklaces/list#necklace-${n.id}`} className={`${design ? "btn-secondary" : "btn-primary"} min-h-[44px]`}>
                        {design ? "Change on the list" : "Send designs and choose"}
                      </Link>
                    )}
                    {design && (
                      <Link href={`/name-necklaces?${new URLSearchParams({ name: n.name, design: String(n.design), width: formatMm(n.widthMm), making })}`} className="btn-secondary min-h-[44px]">
                        Print this one
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {canChange && (
        <details>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-ink-900">Add another name to this order</summary>
          <div className="mt-2"><AddOrderNecklaces orderId={orderId} /></div>
        </details>
      )}
    </section>
  );
}
