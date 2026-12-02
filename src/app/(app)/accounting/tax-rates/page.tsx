import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { createTaxRate, toggleTaxRateEnabled } from "./actions";

export default async function TaxRatesPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const [rates, liabilityAccounts] = await Promise.all([
    db.taxRate.findMany({ include: { account: true }, orderBy: { name: "asc" } }),
    db.account.findMany({ where: { type: "LIABILITY", active: true }, orderBy: { code: "asc" } }),
  ]);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Tax Rates</h1>
          <p className="text-sm text-stone-500">
            Named tax rates (e.g. VAT 18%) staff pick on a Sale instead of typing a number. Each one posts the tax
            it collects to its own liability account, kept separate from Jewelry Sales revenue.
          </p>
        </div>
        <Link href="/accounting" className="btn-secondary">
          Back to Accounting
        </Link>
      </div>

      <div className="card overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Name</th>
              <th>Rate</th>
              <th>Posts to</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => (
              <tr key={r.id} className={r.enabled ? undefined : "opacity-60"}>
                <td className="font-medium">{r.name}</td>
                <td>{r.rate}%</td>
                <td className="text-xs text-stone-500">
                  {r.account.code} — {r.account.name}
                </td>
                <td>
                  <span className={`badge ${r.enabled ? "bg-green-100 text-green-700" : "bg-stone-200 text-stone-600"}`}>
                    {r.enabled ? "Enabled" : "Disabled"}
                  </span>
                </td>
                <td>
                  <form action={toggleTaxRateEnabled.bind(null, r.id)}>
                    <button type="submit" className="text-xs text-brand-700 hover:underline">
                      {r.enabled ? "Disable" : "Enable"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {rates.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-stone-400">
                  No tax rates yet — sales stay untaxed (or use the free-typed amount) until you add one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card max-w-md">
        <h2 className="mb-3 font-medium">Add a tax rate</h2>
        {liabilityAccounts.length === 0 ? (
          <p className="text-sm text-stone-500">
            No liability accounts available yet — set up the{" "}
            <Link href="/accounting/chart-of-accounts" className="text-brand-700 hover:underline">
              Chart of Accounts
            </Link>{" "}
            first (it has a liability section you can add a dedicated &ldquo;Tax Payable&rdquo; account to).
          </p>
        ) : (
          <form action={createTaxRate} className="space-y-3">
            <div>
              <label className="label">Name</label>
              <input className="input" name="name" placeholder="e.g. VAT 18%" required />
            </div>
            <div>
              <label className="label">Rate (%)</label>
              <input className="input" name="rate" type="number" step="0.01" min="0" max="100" required />
            </div>
            <div>
              <label className="label">Posts to</label>
              <select className="input" name="accountId" required>
                {liabilityAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn-primary">
              Add tax rate
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
