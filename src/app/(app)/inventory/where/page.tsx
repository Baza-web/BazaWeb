import { ScanToFind } from "@/components/custody/ScanToFind";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Barcode, MagnifyingGlass, Info } from "@phosphor-icons/react/ssr";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageBrokers, canManageInventory, canManagePriceCode } from "@/lib/rbac";
import {
  CUSTODY_PAGE_SIZE,
  CUSTODY_TABS,
  CUSTODY_TAB_LABELS,
  getCustodyRows,
  getCustodyTotals,
  resolveScan,
  type CustodyRow,
  type CustodyTab,
} from "@/lib/custody";
import { daysOutText, formatCarats } from "@/lib/custodyLabels";
import { formatDate } from "@/lib/utils";
import { ItemStatusBadge, OutFlagBadge } from "@/components/custody/MovementIcon";

/**
 * "Where is my stock" — every stone grouped by who has it right now.
 *
 * Open to every signed-in role, exactly like the Inventory list it sits
 * under: stock is visible company-wide, and this page shows no prices or
 * costs at all (those stay on the dashboard tiles, gated by canViewCost).
 */
export default async function WhereIsMyStockPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; scan?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  const params = await searchParams;
  const tab: CustodyTab = (CUSTODY_TABS as readonly string[]).includes(params.tab ?? "") ? (params.tab as CustodyTab) : "shop";
  const scan = (params.scan ?? "").trim().slice(0, 300);

  // A scanner types the code and presses Enter: an exact stock number or QR
  // code jumps straight to that stone. Anything else falls through to a
  // plain text filter below — a miss is never an error page.
  if (scan) {
    const hit = await resolveScan(scan);
    if (hit) redirect(`/inventory/${hit.itemId}`);
  }

  const [rows, totals] = await Promise.all([getCustodyRows(tab, { q: scan || undefined }), getCustodyTotals()]);
  const canAdd = canManageInventory(session.roles);
  const showHolderColumns = tab !== "shop";
  const held = tab === "held";
  const words = held
    ? { holder: "Owner (supplier)", with: "Belongs to ", date: "Date received", days: "Held for", sent: "Received", after: "" }
    : { holder: "Holder", with: "With ", date: "Date sent", days: "Days out", sent: "Sent", after: " out" };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="page-title">Where is my stock</h1>
          <p className="text-sm text-stone-500">Who has every stone right now, and since when.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManagePriceCode(session.roles) && (
            <Link href="/inventory/price-code" className="btn-secondary">
              Price code
            </Link>
          )}
          <Link href="/inventory" className="btn-secondary">
            All inventory
          </Link>
        </div>
      </div>

      <form action="/inventory/where" className="card" role="search">
        <input type="hidden" name="tab" value={tab} />
        <label htmlFor="scan-box" className="label !flex items-center gap-1.5">
          <Barcode size={15} aria-hidden="true" />
          Scan a label, or type a stock number
        </label>
        <div className="flex gap-2">
          <input
            id="scan-box"
            className="input min-h-[44px] text-base"
            name="scan"
            defaultValue={scan}
            placeholder="Scan the QR or barcode, then Enter"
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="search"
          />
          <button type="submit" className="btn-primary min-h-[44px] shrink-0">
            <MagnifyingGlass size={16} aria-hidden="true" />
            Find
          </button>
        </div>
        <ScanToFind className="btn-secondary mt-2 min-h-[44px] w-full sm:w-auto" />
        <p className="mt-1.5 text-xs text-stone-500">
          An exact stock number or a scanned label opens that stone. Anything else filters the list below.
        </p>
      </form>

      {scan && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            No stone has the stock number or label code <span className="font-semibold">&ldquo;{scan}&rdquo;</span>. Showing
            stock that contains it instead.{" "}
            <Link href={`/inventory/where?tab=${tab}`} className="font-medium underline">
              Clear
            </Link>
          </p>
        </div>
      )}

      <nav aria-label="Stock location" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {CUSTODY_TABS.map((t) => {
          const active = t === tab;
          return (
            <Link
              key={t}
              href={`/inventory/where?tab=${t}${scan ? `&scan=${encodeURIComponent(scan)}` : ""}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
                active
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
              }`}
            >
              {CUSTODY_TAB_LABELS[t]}
              <span className={`rounded-full px-1.5 text-xs ${active ? "bg-white/20" : "bg-stone-100 text-stone-600"}`}>
                {totals[t].pieces}
              </span>
            </Link>
          );
        })}
      </nav>

      {held && (
        <p className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
          <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            These stones belong to a supplier and are in your care on consignment. They can be sold, but they are not counted in your own
            stock value. Each one is also listed under wherever it physically is.
          </span>
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState tab={tab} filtered={!!scan} canAdd={canAdd} canMemo={canManageBrokers(session.roles)} />
      ) : (
        <>
          {/* Phones: one card per stone. */}
          <ul className="space-y-3 md:hidden">
            {rows.map((r) => (
              <li key={r.key}>
                <Link href={`/inventory/${r.itemId}`} className="card block p-4 active:bg-stone-50">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-stone-500">{r.sku}</p>
                      <p className="font-medium text-ink-900">{r.name}</p>
                      <p className="text-sm text-stone-600">
                        {[r.gemstoneType, r.caratWeight ? formatCarats(r.caratWeight) : null, r.pieces > 1 ? `${r.pieces} pcs` : null]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                    </div>
                    {!showHolderColumns && <ItemStatusBadge status={r.status} />}
                  </div>
                  <div className="mt-2 border-t border-stone-100 pt-2 text-sm">
                    <p className="text-ink-900">
                      <span className="text-stone-500">{showHolderColumns ? words.with : "At "}</span>
                      {r.holderName}
                      {r.reference && <span className="text-stone-500"> · {r.reference}</span>}
                    </p>
                    {r.sentAt && (
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-stone-600">
                        {words.sent} {formatDate(r.sentAt)} · {daysOutText(r.daysOut ?? 0)}
                        {r.daysOut ? words.after : ""}
                        <OutFlagBadge flag={r.flag} />
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Wider screens: a table. */}
          <div className="card hidden overflow-x-auto p-0 md:block">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Stock no</th>
                  <th scope="col">Stone</th>
                  <th scope="col">Carats</th>
                  <th scope="col">Pieces</th>
                  <th scope="col">{showHolderColumns ? words.holder : "Branch"}</th>
                  {showHolderColumns ? (
                    <>
                      <th scope="col">{words.date}</th>
                      <th scope="col">{words.days}</th>
                    </>
                  ) : (
                    <th scope="col">Status</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="whitespace-nowrap">
                      <Link href={`/inventory/${r.itemId}`} className="font-medium text-brand-700 hover:underline">
                        {r.sku}
                      </Link>
                    </td>
                    <td>
                      {r.name}
                      {r.gemstoneType && <span className="text-stone-500"> · {r.gemstoneType}</span>}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{r.caratWeight ? formatCarats(r.caratWeight) : "—"}</td>
                    <td className="tabular-nums">{r.pieces}</td>
                    <td>
                      {r.holderName}
                      {r.reference && <span className="block text-xs text-stone-500">{r.reference}</span>}
                    </td>
                    {showHolderColumns ? (
                      <>
                        <td className="whitespace-nowrap">{r.sentAt ? formatDate(r.sentAt) : "—"}</td>
                        <td>
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="whitespace-nowrap tabular-nums">{r.daysOut !== null ? daysOutText(r.daysOut) : "—"}</span>
                            <OutFlagBadge flag={r.flag} />
                          </span>
                        </td>
                      </>
                    ) : (
                      <td>
                        <ItemStatusBadge status={r.status} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {rows.length >= CUSTODY_PAGE_SIZE && (
            <p className="text-xs text-stone-500">
              Showing the first {CUSTODY_PAGE_SIZE}. Scan or type a stock number above to find a particular stone.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function EmptyState({ tab, filtered, canAdd, canMemo }: { tab: CustodyTab; filtered: boolean; canAdd: boolean; canMemo: boolean }) {
  const copy: Record<CustodyTab, { title: string; body: string; action?: { href: string; label: string } }> = {
    shop: {
      title: "Nothing in the shop yet",
      body: "Stones and pieces you add to inventory appear here while they are on the premises.",
      action: canAdd ? { href: "/inventory/new", label: "Add an item" } : undefined,
    },
    booths: {
      title: "No stones are at a booth",
      body: "Stones you take to a gem or jewellery show are listed here until they are sold or brought back.",
      action: canAdd ? { href: "/inventory/booths", label: "Open booths" } : undefined,
    },
    cutters: {
      title: "No stones are with a cutter",
      body: "When a stone goes out for recutting it is listed here with the cutter's name and how long it has been out.",
      action: { href: "/inventory", label: "Choose a stone from inventory" },
    },
    labs: {
      title: "No stones are at a lab",
      body: "When a stone goes out for a certificate it is listed here with the lab's name and how long it has been out.",
      action: { href: "/inventory", label: "Choose a stone from inventory" },
    },
    consignment: {
      title: "Nothing is out on consignment",
      body: "Stones issued on a memo are listed here until they are returned or sold.",
      action: canMemo ? { href: "/brokers", label: "Issue a memo" } : undefined,
    },
    held: {
      title: "You aren't holding anyone else's stones",
      body: "A stone a supplier leaves with you on consignment is listed here once you mark it on its item page: open the item, then choose \"Held on consignment from a supplier\".",
      action: canAdd ? { href: "/inventory", label: "Choose an item from inventory" } : undefined,
    },
    transit: {
      title: "Nothing is in transit",
      body: "Stones sent to another branch are listed here until that branch confirms receipt.",
      action: canAdd ? { href: "/inventory/transfers", label: "Open stock transfers" } : undefined,
    },
  };
  const c = copy[tab];
  return (
    <div className="card py-10 text-center">
      <p className="font-medium text-ink-900">{filtered ? `No match under "${CUSTODY_TAB_LABELS[tab]}"` : c.title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-stone-500">
        {filtered ? "Try another tab, or clear the search to see everything here." : c.body}
      </p>
      {!filtered && c.action && (
        <Link href={c.action.href} className="btn-secondary mt-4">
          {c.action.label}
        </Link>
      )}
    </div>
  );
}
