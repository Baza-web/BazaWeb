import { canOpen } from "@/lib/tools";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRecordSale, isCompanyWide } from "@/lib/rbac";
import { formatMoney, formatDateTime } from "@/lib/utils";
import { computeExpectedCash, foreignCash } from "@/lib/cashDrawer";
import { openCashDrawer, closeCashDrawer } from "./actions";

export default async function CashDrawerPage({
  searchParams,
}: {
  searchParams: Promise<{ branchId?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const companyWide = isCompanyWide(session.roles);
  const branches = companyWide ? await db.branch.findMany({ orderBy: { name: "asc" } }) : [];
  const { branchId: filterBranchId } = await searchParams;
  const branchId: string | undefined = companyWide ? filterBranchId || branches[0]?.id : session.branchId ?? undefined;

  const [openSession, history] = branchId
    ? await Promise.all([
        db.cashDrawerSession.findFirst({
          where: { branchId, closedAt: null },
          include: { openedBy: true },
        }),
        db.cashDrawerSession.findMany({
          where: { branchId, closedAt: { not: null } },
          include: { openedBy: true, closedBy: true },
          orderBy: { closedAt: "desc" },
          take: 20,
        }),
      ])
    : [null, []];

  const [runningExpected, otherCash] = openSession ? await Promise.all([computeExpectedCash(openSession), foreignCash(openSession)]) : [null, []];

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Cash Drawer</h1>
          <p className="text-sm text-stone-500">
            Open a shift with a declared float, close it with what&apos;s actually counted — the difference is
            the variance, computed from every cash payment logged during the shift.
          </p>
        </div>
        {canOpen(session.tools, "/accounting") && (
          <Link href="/accounting" className="btn-secondary">
            Back to Accounting
          </Link>
        )}
      </div>

      {companyWide && branches.length > 1 && (
        <form className="card flex flex-wrap items-end gap-3" action="/accounting/cash-drawer">
          <div>
            <label className="label">Branch</label>
            <select className="input" name="branchId" defaultValue={branchId}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-secondary">
            Apply
          </button>
        </form>
      )}

      {!branchId ? (
        <p className="text-sm text-stone-500">No branch to show.</p>
      ) : openSession ? (
        <div className="card space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-stone-500">Shift opened</p>
              <p className="font-medium">
                {formatDateTime(openSession.openedAt)} by {openSession.openedBy.name}
              </p>
            </div>
            <span className="badge bg-green-100 text-green-700">Open</span>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-stone-500">Opening float</p>
              <p className="font-medium">{formatMoney(openSession.openingFloat, session.currency)}</p>
            </div>
            <div>
              <p className="text-stone-500">Expected cash right now</p>
              <p className="font-medium">{formatMoney(runningExpected ?? openSession.openingFloat, session.currency)}</p>
            </div>
          </div>
          {otherCash.length > 0 && (
            <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600">
              Also taken in cash, to count separately: {otherCash.map((c) => formatMoney(c.amount, c.currency)).join(", ")}. Leave these out of the
              counted cash below.
            </p>
          )}
          <form action={closeCashDrawer.bind(null, openSession.id)} className="space-y-3 border-t border-stone-100 pt-4">
            <div>
              <label className="label">Counted cash ({session.currency})</label>
              <input className="input" type="number" step="0.01" min="0" name="countedCash" required />
            </div>
            <div>
              <label className="label">Notes (optional)</label>
              <textarea className="input" name="notes" rows={2} />
            </div>
            <button type="submit" className="btn-primary">
              Close shift
            </button>
          </form>
        </div>
      ) : (
        <div className="card space-y-3">
          <p className="text-sm text-stone-500">No open shift for this branch.</p>
          <form action={openCashDrawer} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="branchId" value={branchId} />
            <div>
              <label className="label">Opening float</label>
              <input className="input w-32" type="number" step="0.01" min="0" name="openingFloat" required defaultValue={0} />
            </div>
            <button type="submit" className="btn-primary">
              Open shift
            </button>
          </form>
        </div>
      )}

      {branchId && history.length > 0 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-3 font-medium">Shift history</h2>
          <table className="table-base">
            <thead>
              <tr>
                <th>Opened</th>
                <th>Closed</th>
                <th>Float</th>
                <th>Expected</th>
                <th>Counted</th>
                <th>Variance</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="text-xs">
                    {formatDateTime(h.openedAt)} ({h.openedBy.name})
                  </td>
                  <td className="text-xs">
                    {h.closedAt ? formatDateTime(h.closedAt) : "—"} ({h.closedBy?.name ?? "—"})
                  </td>
                  <td>{formatMoney(h.openingFloat, session.currency)}</td>
                  <td>{formatMoney(h.expectedCash ?? 0, session.currency)}</td>
                  <td>{formatMoney(h.countedCash ?? 0, session.currency)}</td>
                  <td className={(h.variance ?? 0) === 0 ? "" : (h.variance ?? 0) > 0 ? "text-green-700" : "text-red-700"}>
                    {formatMoney(h.variance ?? 0, session.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
