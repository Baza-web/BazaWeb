import Link from "next/link";
import type { CustodyJobStatus, Prisma } from "@prisma/client";
import { MagnifyingGlass, Scissors } from "@phosphor-icons/react/ssr";
import { FoldOnPhone } from "@/components/FoldOnPhone";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, canViewCost } from "@/lib/rbac";
import { daysBetween, daysOutPhrase, daysOutText, formatCarats, outFlag } from "@/lib/custodyLabels";
import { formatDate, formatMoney, round2 } from "@/lib/utils";
import { FeeStateBadge, JobStatusBadge, OutFlagBadge } from "@/components/custody/MovementIcon";

const TABS = [
  { key: "out", label: "With cutters", status: "OUT" },
  { key: "received", label: "Received", status: "RECEIVED" },
  { key: "cancelled", label: "Cancelled", status: "CANCELLED" },
] as const satisfies readonly { key: string; label: string; status: CustodyJobStatus }[];
type TabKey = (typeof TABS)[number]["key"];

const PAGE_SIZE = 200;

/** "0.35 ct", or "0.03 ct heavier" for the rare job where a weight above the weight sent was knowingly accepted. */
function lostText(lost: number | null) {
  if (lost === null) return "—";
  return lost < 0 ? `${formatCarats(Math.abs(lost))} heavier` : formatCarats(lost);
}

function dayStart(value: string | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : null;
}

/**
 * Every recut job: what is out with which cutter, and what came back. Open to
 * anyone who can see inventory (same company-wide view as the stock list);
 * fees and cost show only to roles that may see cost. Sending / receiving
 * happens on the stone's own page.
 */
export default async function RecuttingPage({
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

  // The period filters on the date that matters for the tab: sent for jobs still out, received / cancelled otherwise.
  const dateField = tab === "out" ? "sentAt" : tab === "received" ? "receivedAt" : "cancelledAt";
  const search: Prisma.RecutJobWhereInput = q
    ? {
        OR: [
          { jobNumber: { contains: q, mode: "insensitive" } },
          { item: { sku: { contains: q, mode: "insensitive" } } },
          { item: { name: { contains: q, mode: "insensitive" } } },
          { cutter: { name: { contains: q, mode: "insensitive" } } },
        ],
      }
    : {};
  const period: Prisma.RecutJobWhereInput = from || to ? { [dateField]: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {};

  const [jobs, counts] = await Promise.all([
    db.recutJob.findMany({
      where: { status, ...search, ...period },
      include: {
        item: { select: { id: true, sku: true, name: true, gemstoneType: true } },
        cutter: { select: { name: true } },
      },
      orderBy: tab === "out" ? { sentAt: "asc" } : tab === "received" ? { receivedAt: "desc" } : { cancelledAt: "desc" },
      take: PAGE_SIZE,
    }),
    db.recutJob.groupBy({ by: ["status"], _count: { _all: true } }),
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

  const totalLost = round2(jobs.reduce((s, j) => s + Math.max(j.weightLost ?? 0, 0), 0));
  const totalFees = round2(jobs.reduce((s, j) => s + (j.fee ?? 0), 0));
  const unpaidFees = round2(jobs.reduce((s, j) => s + (j.fee && !j.feePaid ? j.fee : 0), 0));
  const feesMissing = jobs.filter((j) => j.fee === null).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="page-title">Recutting</h1>
          <p className="text-sm text-stone-500">Stones out with cutters, and what came back.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Link href="/inventory/directory" className="btn-secondary">
              Cutters &amp; labs
            </Link>
          )}
          <Link href="/inventory/where?tab=cutters" className="btn-secondary">
            Where is my stock
          </Link>
        </div>
      </div>

      <FoldOnPhone label="Search" open={filtered}>
        <form action="/inventory/recutting" className="card grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end" role="search">
          <input type="hidden" name="tab" value={tab} />
          <div>
            <label htmlFor="recut-q" className="label">
              Stock number or job number
            </label>
            <input id="recut-q" name="q" defaultValue={q} className="input min-h-[44px] text-base sm:text-sm" placeholder="e.g. GS-1002 or RC-004" autoComplete="off" enterKeyHint="search" />
          </div>
          <div>
            <label htmlFor="recut-from" className="label">
              {tab === "out" ? "Sent from" : tab === "received" ? "Received from" : "Cancelled from"}
            </label>
            <input id="recut-from" name="from" type="date" defaultValue={params.from ?? ""} className="input min-h-[44px] text-base sm:text-sm" />
          </div>
          <div>
            <label htmlFor="recut-to" className="label">
              To
            </label>
            <input id="recut-to" name="to" type="date" defaultValue={params.to ?? ""} className="input min-h-[44px] text-base sm:text-sm" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary min-h-[44px] flex-1 sm:flex-none">
              <MagnifyingGlass size={16} aria-hidden="true" />
              Show
            </button>
            {filtered && (
              <Link href={`/inventory/recutting?tab=${tab}`} className="btn-secondary min-h-[44px]">
                Clear
              </Link>
            )}
          </div>
        </form>
      </FoldOnPhone>

      <nav aria-label="Recut jobs" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => {
          const active = t.key === tab;
          return (
            <Link
              key={t.key}
              href={`/inventory/recutting?${qs(t.key)}`}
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

      {tab === "received" && jobs.length > 0 && (
        <p className="text-sm text-stone-600">
          {jobs.length} {jobs.length === 1 ? "job" : "jobs"} shown · {formatCarats(totalLost)} lost in cutting
          {showCost && (
            <>
              {" "}
              · fees {formatMoney(totalFees, session.currency)}
              {unpaidFees > 0 && <> ({formatMoney(unpaidFees, session.currency)} unpaid)</>}
              {feesMissing > 0 && (
                <>
                  {" "}
                  · {feesMissing} {feesMissing === 1 ? "fee" : "fees"} still to be entered
                </>
              )}
            </>
          )}
        </p>
      )}

      {jobs.length === 0 ? (
        <div className="card flex flex-col items-center py-10 text-center">
          <Scissors size={32} className="text-stone-400" aria-hidden="true" />
          <p className="mt-3 font-medium text-ink-900">
            {filtered
              ? "No recut jobs match this search"
              : tab === "out"
                ? "No stones are with a cutter"
                : tab === "received"
                  ? "No stones have come back from a cutter yet"
                  : "No cancelled jobs"}
          </p>
          <p className="mt-1 max-w-md text-sm text-stone-600">
            {filtered
              ? "Try a different stock number, job number or period."
              : tab === "out"
                ? "To send one, open the stone in Inventory and choose “Send to cutter”. It is listed here until it is received back."
                : tab === "received"
                  ? "When a stone is received back, its new weight and the weight lost are kept here."
                  : "A job is cancelled when the stone comes back uncut."}
          </p>
          {filtered ? (
            <Link href={`/inventory/recutting?tab=${tab}`} className="btn-secondary mt-4">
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
          {/* Phones: one card per job. */}
          <ul className="space-y-3 md:hidden">
            {jobs.map((j) => {
              const flag = j.status === "OUT" ? outFlag(j.sentAt, j.expectedReturnAt) : null;
              return (
                <li key={j.id}>
                  <Link href={`/inventory/${j.item.id}`} className="card block p-4 active:bg-stone-50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-stone-500">
                          {j.jobNumber} · {j.item.sku}
                        </p>
                        <p className="font-medium text-ink-900">{j.item.name}</p>
                        <p className="text-sm text-stone-600">Cutter: {j.cutter.name}</p>
                      </div>
                      <JobStatusBadge status={j.status} outLabel="With cutter" />
                    </div>
                    <div className="mt-2 space-y-0.5 border-t border-stone-100 pt-2 text-sm text-stone-600">
                      <p>
                        Sent {formatDate(j.sentAt)} at {formatCarats(j.weightSent)}
                        {j.status === "OUT" && <> · {daysOutPhrase(daysBetween(j.sentAt))}</>}
                      </p>
                      {j.status === "OUT" && j.expectedReturnAt && <p>Expected back {formatDate(j.expectedReturnAt)}</p>}
                      {j.status === "RECEIVED" && j.receivedAt && j.weightReceived !== null && (
                        <p>
                          Back {formatDate(j.receivedAt)} at {formatCarats(j.weightReceived)}
                          {j.weightLost !== null && <> · {lostText(j.weightLost)}{j.weightLost > 0 && " lost"}</>}
                        </p>
                      )}
                      {j.status === "CANCELLED" && j.cancelledAt && <p>Cancelled {formatDate(j.cancelledAt)} — returned uncut</p>}
                      {showCost && j.status === "RECEIVED" && j.fee !== null && j.fee > 0 && <p>Fee {formatMoney(j.fee, session.currency)}</p>}
                    </div>
                    {(flag?.level !== "ok" || (showCost && j.status === "RECEIVED")) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {flag && <OutFlagBadge flag={flag} />}
                        {showCost && j.status === "RECEIVED" && <FeeStateBadge fee={j.fee} paid={j.feePaid} />}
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
                  <th scope="col">Job</th>
                  <th scope="col">Stone</th>
                  <th scope="col">Cutter</th>
                  <th scope="col">Sent</th>
                  {tab === "out" && <th scope="col">Days out</th>}
                  {tab === "received" && (
                    <>
                      <th scope="col">Received</th>
                      <th scope="col">Weight lost</th>
                      {showCost && (
                        <th scope="col" className="text-right">
                          Fee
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
                {jobs.map((j) => {
                  const flag = outFlag(j.sentAt, j.expectedReturnAt);
                  return (
                    <tr key={j.id}>
                      <td className="whitespace-nowrap font-medium">{j.jobNumber}</td>
                      <td>
                        <span className="block text-xs text-stone-500">{j.item.sku}</span>
                        {j.item.name}
                      </td>
                      <td>{j.cutter.name}</td>
                      <td className="whitespace-nowrap">
                        {formatDate(j.sentAt)}
                        <span className="block text-xs text-stone-500">{formatCarats(j.weightSent)}</span>
                      </td>
                      {tab === "out" && (
                        <td>
                          <span className="whitespace-nowrap">{daysOutText(daysBetween(j.sentAt))}</span>
                          {j.expectedReturnAt && <span className="block text-xs text-stone-500">Expected {formatDate(j.expectedReturnAt)}</span>}
                          {flag.level !== "ok" && (
                            <span className="mt-1 block">
                              <OutFlagBadge flag={flag} />
                            </span>
                          )}
                        </td>
                      )}
                      {tab === "received" && (
                        <>
                          <td className="whitespace-nowrap">
                            {j.receivedAt ? formatDate(j.receivedAt) : "—"}
                            <span className="block text-xs text-stone-500">{j.weightReceived !== null ? formatCarats(j.weightReceived) : ""}</span>
                          </td>
                          <td className="whitespace-nowrap">
                            {lostText(j.weightLost)}
                            {j.weightLost !== null && j.weightLost > 0 && j.weightSent > 0 && (
                              <span className="block text-xs text-stone-500">{Math.round((j.weightLost / j.weightSent) * 1000) / 10}%</span>
                            )}
                          </td>
                          {showCost && (
                            <td className="text-right">
                              {j.fee !== null && j.fee > 0 && <span className="block whitespace-nowrap">{formatMoney(j.fee, session.currency)}</span>}
                              <FeeStateBadge fee={j.fee} paid={j.feePaid} />
                            </td>
                          )}
                        </>
                      )}
                      {tab === "cancelled" && <td className="whitespace-nowrap">{j.cancelledAt ? formatDate(j.cancelledAt) : "—"}</td>}
                      <td className="whitespace-nowrap text-right">
                        <Link href={`/inventory/${j.item.id}`} className="text-sm font-medium text-brand-700 hover:underline">
                          {tab === "out" && canManage ? "Receive back" : "Open"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {jobs.length === PAGE_SIZE && <p className="text-xs text-stone-500">Showing the first {PAGE_SIZE} jobs — narrow the period or search to see others.</p>}
        </>
      )}
    </div>
  );
}
