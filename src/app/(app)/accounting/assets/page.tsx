import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { formatMoney, formatDate, round2 } from "@/lib/utils";
import { createAsset, runDepreciationForCurrentMonth, disposeAsset } from "./actions";

export default async function AssetsPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const [assets, branches] = await Promise.all([
    db.asset.findMany({ include: { branch: true }, orderBy: { createdAt: "desc" } }),
    db.branch.findMany({ orderBy: { name: "asc" } }),
  ]);

  const active = assets.filter((a) => a.status === "ACTIVE");
  const disposed = assets.filter((a) => a.status === "DISPOSED");
  const totalBookValue = active.reduce((s, a) => s + round2(a.purchaseCost - a.accumulatedDepreciation), 0);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Fixed Assets</h1>
          <p className="text-sm text-stone-500">
            Workshop equipment, display cases, vehicles — not resale inventory. Depreciated straight-line each
            month so the Balance Sheet&apos;s Fixed Assets line reflects real net book value.
          </p>
        </div>
        <Link href="/accounting" className="btn-secondary">
          Back to Accounting
        </Link>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-stone-500">Net book value across {active.length} active asset(s)</p>
          <p className="text-xl font-semibold">{formatMoney(totalBookValue, session.currency)}</p>
        </div>
        <form action={runDepreciationForCurrentMonth}>
          <button type="submit" className="btn-primary">
            Run depreciation for this month
          </button>
        </form>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="mb-3 font-medium">Active assets</h2>
        <table className="table-base">
          <thead>
            <tr>
              <th>Name</th>
              <th>Category</th>
              <th>Branch</th>
              <th>Purchased</th>
              <th>Cost</th>
              <th>Accum. depreciation</th>
              <th>Book value</th>
              <th>Dispose</th>
            </tr>
          </thead>
          <tbody>
            {active.map((a) => (
              <tr key={a.id}>
                <td className="font-medium">{a.name}</td>
                <td className="text-xs text-stone-500">{a.category}</td>
                <td className="text-xs text-stone-500">{a.branch.name}</td>
                <td className="text-xs text-stone-500">{formatDate(a.purchaseDate)}</td>
                <td>{formatMoney(a.purchaseCost, session.currency)}</td>
                <td>{formatMoney(a.accumulatedDepreciation, session.currency)}</td>
                <td className="font-medium">{formatMoney(round2(a.purchaseCost - a.accumulatedDepreciation), session.currency)}</td>
                <td>
                  <form action={disposeAsset.bind(null, a.id)} className="flex items-center gap-2">
                    <input className="input w-24" type="number" step="0.01" min="0" name="proceeds" placeholder="Proceeds" />
                    <button type="submit" className="text-xs text-red-600 hover:underline">
                      Dispose
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {active.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-stone-400">
                  No active assets yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {disposed.length > 0 && (
        <div className="card overflow-x-auto">
          <h2 className="mb-3 font-medium">Disposed assets</h2>
          <table className="table-base">
            <thead>
              <tr>
                <th>Name</th>
                <th>Disposed</th>
                <th>Proceeds</th>
              </tr>
            </thead>
            <tbody>
              {disposed.map((a) => (
                <tr key={a.id} className="opacity-60">
                  <td>{a.name}</td>
                  <td className="text-xs text-stone-500">{a.disposedAt ? formatDate(a.disposedAt) : "—"}</td>
                  <td>{formatMoney(a.disposalProceeds ?? 0, session.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card max-w-md">
        <h2 className="mb-3 font-medium">Add an asset</h2>
        <form action={createAsset} className="space-y-3">
          <div>
            <label className="label">Name</label>
            <input className="input" name="name" placeholder="e.g. Polishing machine" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Category</label>
              <input className="input" name="category" placeholder="e.g. Workshop equipment" required />
            </div>
            <div>
              <label className="label">Branch</label>
              <select className="input" name="branchId" required>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Purchase date</label>
              <input className="input" type="date" name="purchaseDate" required />
            </div>
            <div>
              <label className="label">Purchase cost</label>
              <input className="input" type="number" step="0.01" min="0" name="purchaseCost" required />
            </div>
            <div>
              <label className="label">Salvage value</label>
              <input className="input" type="number" step="0.01" min="0" name="salvageValue" defaultValue={0} />
            </div>
            <div>
              <label className="label">Useful life (months)</label>
              <input className="input" type="number" min="1" name="usefulLifeMonths" required />
            </div>
          </div>
          <div>
            <label className="label">Notes (optional)</label>
            <textarea className="input" name="notes" rows={2} />
          </div>
          <button type="submit" className="btn-primary">
            Add asset
          </button>
        </form>
      </div>
    </div>
  );
}
