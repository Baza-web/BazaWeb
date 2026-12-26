import Link from "next/link";
import type { CustodyJobStatus, Prisma } from "@prisma/client";
import { MagnifyingGlass, Flask } from "@phosphor-icons/react/ssr";
import { FoldOnPhone } from "@/components/FoldOnPhone";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, canViewCost } from "@/lib/rbac";
import { daysBetween, daysOutPhrase, daysOutText, outFlag } from "@/lib/custodyLabels";
import { formatDate, formatMoney } from "@/lib/utils";
import { JobStatusBadge, OutFlagBadge } from "@/components/custody/MovementIcon";

const TABS = [
  { key: "out", label: "At labs", status: "OUT" },
  { key: "returned", label: "Returned", status: "RECEIVED" },
  { key: "cancelled", label: "Cancelled", status: "CANCELLED" },
] as const satisfies readonly { key: string; label: string; status: CustodyJobStatus }[];
type TabKey = (typeof TABS)[number]["key"];

const PAGE_SIZE = 200;

function dayStart(value: string | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
}

/**
 * Trips to outside labs: what is at which lab, and what came back with which
 * certificate number. Open to anyone who can see inventory; the lab's fee
 * shows only to roles that may see cost. Sending / receiving happens on the
 * stone's own page. (In-house GemLab certification is a separate module.)
 */
export default async function LabTripsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; q?: string; from?: string; to?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  const params = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === params.tab) ? (params.tab as TabKey) : "out";
  const status = TABS.find((t) => t.key === tab)!.status;
  const q = (params.q ?? "").trim();
  const from = dayStart(params.from);
  const toStart = dayStart(params.to);
  const to = toStart ? new Date(toStart.getTime() + 86_400_000 - 1) : null;
  const showCost = canViewCost(session.roles);
  const canManage = canManageInventory(session.roles);

  const dateField = tab === "out" ? "sentAt" : tab === "returned" ? "returnedAt" : "cancelledAt";
  const search: Prisma.LabTripWhereInput = q
    ? {
        OR: [
          { tripNumber: { contains: q, mode: "insensitive" } },
          { certificateNumber: { contains: q, mode: "insensitive" } },
          { item: { sku: { contains: q, mode: "insensitive" } } },
          { item: { name: { contains: q, mode: "insensitive" } } },
          { lab: { name: { contains: q, mode: "insensitive" } } },
        ],
      }
    : {};
  const period: Prisma.LabTripWhereInput = from || to ? { [dateField]: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};

  const [trips, counts] = await Promise.all([
    db.labTrip.findMany({
      where: { status, ...search, ...period },
      include: { item: { select: { id: true, sku: true, name: true } }, lab: { select: { name: true } } },
      orderBy: tab === "out" ? { sentAt: "asc" } : tab === "returned" ? { returnedAt: "desc" } : { cancelledAt: "desc" },
      take: PAGE_SIZE,
    }),
    db.labTrip.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const countFor = (s: CustodyJobStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const filtered = Boolean(q || from || to);
  const qs = (t: TabKey) => {
    const p = new URLSearchParams({ tab: t });
    if (q) p.set("q", q);
    if (params.from) p.set("from", params.from);
    if (params.to) p.set("to", params.to);
    return p.toString();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="page-title">Lab trips</h1>
          <p className="text-sm text-stone-500">Stones out at outside labs, and the certificates that came back.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Link href="/inventory/directory?kind=lab" className="btn-secondary">
              Cutters &amp; labs
            </Link>
          )}
          <Link href="/inventory/where?tab=labs" className="btn-secondary">
            Where is my stock
          </Link>
        </div>
      </div>

      <FoldOnPhone label="Search" open={filtered}>
        <form action="/inventory/lab-trips" className="card grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end" role="search">
          <input type="hidden" name="tab" value={tab} />
          <div>
            <label htmlFor="lab-q" className="label">
              Stock number, trip number or certificate number
            </label>
            <input id="lab-q" name="q" defaultValue={q} className="input min-h-[44px] text-base sm:text-sm" placeholder="e.g. GS-1002 or LB-004" autoComplete="off" enterKeyHint="search" />
          </div>
          <div>
            <label htmlFor="lab-from" className="label">
              {tab === "out" ? "Sent from" : tab === "returned" ? "Back from" : "Cancelled from"}
            </label>
            <input id="lab-from" name="from" type="date" defaultValue={params.from ?? ""} className="input min-h-[44px] text-base sm:text-sm" />
          </div>
          <div>
            <label htmlFor="lab-to" className="label">
              To
            </label>
            <input id="lab-to" name="to" type="date" defaultValue={params.to ?? ""} className="input min-h-[44px] text-base sm:text-sm" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary min-h-[44px] flex-1 sm:flex-none">
              <MagnifyingGlass size={16} aria-hidden="true" />
              Show
            </button>
            {filtered && (
              <Link href={`/inventory/lab-trips?tab=${tab}`} className="btn-secondary min-h-[44px]">
                Clear
              </Link>
            )}
          </div>
        </form>
      </FoldOnPhone>

      <nav aria-label="Lab trips" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => {
          const active = t.key === tab;
          return (
            <Link
              key={t.key}
              href={`/inventory/lab-trips?${qs(t.key)}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
                active ? "border-brand-600 bg-brand-600 text-white" : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
              }`}
            >
              {t.label}
              <span className={`rounded-full px-1.5 text-xs ${active ? "bg-white/20" : "bg-stone-100 text-stone-600"}`}>{countFor(t.status)}</span>
            </Link>
          );
        })}
      </nav>

      {trips.length === 0 ? (
        <div className="card flex flex-col items-center py-10 text-center">
          <Flask size={32} className="text-stone-400" aria-hidden="true" />
          <p className="mt-3 font-medium text-ink-900">
            {filtered ? "No lab trips match this search" : tab === "out" ? "No stones are at a lab" : tab === "returned" ? "No stones have come back from a lab yet" : "No cancelled trips"}
          </p>
          <p className="mt-1 max-w-md text-sm text-stone-600">
            {filtered
              ? "Try a different stock number, trip number, certificate number or period."
              : tab === "out"
                ? "To send one, open the stone in Inventory and choose “Send to lab”. It is listed here until it is back."
                : tab === "returned"
                  ? "When a stone is back from a lab, its certificate number is kept here."
                  : "A trip is cancelled when the stone comes back without a certificate."}
          </p>
          {filtered ? (
            <Link href={`/inventory/lab-trips?tab=${tab}`} className="btn-secondary mt-4">
              Clear search
            </Link>
          ) : (
            tab === "out" && (
              <Link href="/inventory" className="btn-primary mt-4">
                Choose a stone from inventory
              </Link>
            )
          )}
        </div>
      ) : (
        <>
          {/* Phones: one card per trip. */}
          <ul className="space-y-3 md:hidden">
            {trips.map((t) => {
              const flag = t.status === "OUT" ? outFlag(t.sentAt, t.expectedReturnAt) : null;
              return (
                <li key={t.id}>
                  <Link href={`/inventory/${t.item.id}`} className="card block p-4 active:bg-stone-50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-stone-500">
                          {t.tripNumber} · {t.item.sku}
                        </p>
                        <p className="font-medium text-ink-900">{t.item.name}</p>
                        <p className="text-sm text-stone-600">Lab: {t.lab.name}</p>
                      </div>
                      <JobStatusBadge status={t.status} outLabel="At lab" />
                    </div>
                    <div className="mt-2 space-y-0.5 border-t border-stone-100 pt-2 text-sm text-stone-600">
                      <p>
                        Sent {formatDate(t.sentAt)}
                        {t.status === "OUT" && <> · {daysOutPhrase(daysBetween(t.sentAt))}</>}
                      </p>
                      {t.status === "OUT" && t.expectedReturnAt && <p>Expected back {formatDate(t.expectedReturnAt)}</p>}
                      {t.status === "RECEIVED" && t.returnedAt && <p>Back {formatDate(t.returnedAt)}</p>}
                      {t.status === "RECEIVED" && <p>{t.certificateNumber ? `Certificate no. ${t.certificateNumber}` : "No certificate number recorded"}</p>}
                      {t.status === "CANCELLED" && t.cancelledAt && <p>Cancelled {formatDate(t.cancelledAt)}</p>}
                      {showCost && t.status === "RECEIVED" && <p>{t.fee === null ? "Lab's fee not entered" : `Lab's fee ${formatMoney(t.fee, session.currency)}`}</p>}
                    </div>
                    {flag && flag.level !== "ok" && (
                      <div className="mt-2">
                        <OutFlagBadge flag={flag} />
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Larger screens: a table. */}
          <div className="card hidden overflow-x-auto p-0 md:block">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Trip</th>
                  <th scope="col">Stone</th>
                  <th scope="col">Lab</th>
                  <th scope="col">Sent</th>
                  {tab === "out" && <th scope="col">Days out</th>}
                  {tab === "returned" && (
                    <>
                      <th scope="col">Back</th>
                      <th scope="col">Certificate no.</th>
                      {showCost && (
                        <th scope="col" className="text-right">
                          Lab&apos;s fee
                        </th>
                      )}
                    </>
                  )}
                  {tab === "cancelled" && <th scope="col">Cancelled</th>}
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {trips.map((t) => {
                  const flag = outFlag(t.sentAt, t.expectedReturnAt);
                  return (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap font-medium">{t.tripNumber}</td>
                      <td>
                        <span className="block text-xs text-stone-500">{t.item.sku}</span>
                        {t.item.name}
                      </td>
                      <td>{t.lab.name}</td>
                      <td className="whitespace-nowrap">{formatDate(t.sentAt)}</td>
                      {tab === "out" && (
                        <td>
                          <span className="whitespace-nowrap">{daysOutText(daysBetween(t.sentAt))}</span>
                          {t.expectedReturnAt && <span className="block text-xs text-stone-500">Expected {formatDate(t.expectedReturnAt)}</span>}
                          {flag.level !== "ok" && (
                            <span className="mt-1 block">
                              <OutFlagBadge flag={flag} />
                            </span>
                          )}
                        </td>
                      )}
                      {tab === "returned" && (
                        <>
                          <td className="whitespace-nowrap">{t.returnedAt ? formatDate(t.returnedAt) : "—"}</td>
                          <td>{t.certificateNumber ?? <span className="text-stone-500">Not recorded</span>}</td>
                          {showCost && <td className="whitespace-nowrap text-right">{t.fee === null ? <span className="text-stone-500">Not entered</span> : formatMoney(t.fee, session.currency)}</td>}
                        </>
                      )}
                      {tab === "cancelled" && <td className="whitespace-nowrap">{t.cancelledAt ? formatDate(t.cancelledAt) : "—"}</td>}
                      <td className="whitespace-nowrap text-right">
                        <Link href={`/inventory/${t.item.id}`} className="text-sm font-medium text-brand-700 hover:underline">
                          {tab === "out" && canManage ? "Back from lab" : "Open"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {trips.length === PAGE_SIZE && <p className="text-xs text-stone-500">Showing the first {PAGE_SIZE} trips — narrow the period or search to see others.</p>}
        </>
      )}
    </div>
  );
}
