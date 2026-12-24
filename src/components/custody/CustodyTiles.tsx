import Link from "next/link";
import { Storefront, Tent, Scissors, Flask, Handshake, HandHeart } from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { ActiveSession } from "@/lib/auth";
import { branchScope, canViewCost } from "@/lib/rbac";
import { getCustodyTotals, type CustodyTab } from "@/lib/custody";
import { formatMoney } from "@/lib/utils";

const TILES: { tab: CustodyTab; label: string; icon: Icon }[] = [
  { tab: "shop", label: "In shop", icon: Storefront },
  { tab: "booths", label: "At booths", icon: Tent },
  { tab: "cutters", label: "With cutters", icon: Scissors },
  { tab: "labs", label: "At labs", icon: Flask },
  { tab: "consignment", label: "On consignment", icon: Handshake },
  { tab: "held", label: "Held for others", icon: HandHeart },
];

/**
 * Dashboard answer to "where is my stock": pieces and carats per location,
 * plus value at cost for roles allowed to see cost (canViewCost) — the figure
 * is simply not rendered for anyone else. Value at cost is our OWN stock
 * only; stones held on consignment from a supplier are totalled separately
 * under "Held for others" (agreed price, not our money). Scoped like the rest of the
 * dashboard (company-wide roles see everything, others their own branch).
 */
export async function CustodyTiles({ session }: { session: ActiveSession }) {
  const totals = await getCustodyTotals(branchScope(session));
  const showCost = canViewCost(session.roles);

  return (
    <section className="card" aria-labelledby="custody-tiles-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="custody-tiles-title" className="section-title">
          Where is my stock
        </h2>
        <Link href="/inventory/where" className="text-xs font-medium text-brand-700 hover:underline">
          See every stone →
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {TILES.map(({ tab, label, icon: Glyph }) => {
          const t = totals[tab];
          return (
            <Link
              key={tab}
              href={`/inventory/where?tab=${tab}`}
              className="rounded-xl border border-stone-200 p-3 transition-colors hover:border-brand-300 hover:bg-brand-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <p className="flex items-center gap-1.5 text-xs font-medium text-stone-600">
                <Glyph size={15} aria-hidden="true" />
                {label}
              </p>
              <p className="mt-1 text-xl font-semibold text-ink-900 sm:text-2xl">
                {t.pieces} <span className="text-sm font-normal text-stone-500">{t.pieces === 1 ? "piece" : "pieces"}</span>
              </p>
              <p className="text-sm text-stone-600">{t.carats} ct</p>
              {showCost && (
                <p className="mt-0.5 break-words text-xs text-stone-500">
                  {tab === "held" ? `${formatMoney(t.costValue, session.currency)} agreed — not your stock` : `${formatMoney(t.costValue, session.currency)} at cost`}
                </p>
              )}
              {!showCost && tab === "held" && <p className="mt-0.5 text-xs text-stone-500">Belongs to suppliers</p>}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
