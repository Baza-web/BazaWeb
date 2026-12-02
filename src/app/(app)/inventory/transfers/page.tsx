import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, isCompanyWide } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { receiveTransfer, cancelTransfer } from "./actions";

export default async function StockTransfersPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const companyWide = isCompanyWide(session.roles);
  const branchFilter = companyWide ? {} : { OR: [{ fromBranchId: session.branchId ?? "__none__" }, { toBranchId: session.branchId ?? "__none__" }] };

  const [pending, history] = await Promise.all([
    db.stockTransfer.findMany({
      where: { status: "IN_TRANSIT", ...branchFilter },
      include: { inventoryItem: true, fromBranch: true, toBranch: true, sentBy: true },
      orderBy: { sentAt: "desc" },
    }),
    db.stockTransfer.findMany({
      where: { status: { not: "IN_TRANSIT" }, ...branchFilter },
      include: { inventoryItem: true, fromBranch: true, toBranch: true, sentBy: true, receivedBy: true },
      orderBy: { sentAt: "desc" },
      take: 30,
    }),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Stock Transfers</h1>
          <p className="text-sm text-stone-500">
            An item is unsellable at either branch while in transit — confirm receipt once it physically arrives.
          </p>
        </div>
        <Link href="/inventory" className="btn-secondary">
          Back to Inventory
        </Link>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="mb-3 font-medium">In transit</h2>
        <table className="table-base">
          <thead>
            <tr>
              <th>Item</th>
              <th>From</th>
              <th>To</th>
              <th>Sent</th>
              <th>Notes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {pending.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/inventory/${t.inventoryItemId}`} className="text-brand-700 hover:underline">
                    {t.inventoryItem.sku} — {t.inventoryItem.name}
                  </Link>
                </td>
                <td className="text-xs text-stone-500">{t.fromBranch.name}</td>
                <td className="text-xs text-stone-500">{t.toBranch.name}</td>
                <td className="text-xs text-stone-500">
                  {formatDateTime(t.sentAt)} by {t.sentBy.name}
                </td>
                <td className="text-xs text-stone-500">{t.notes ?? "—"}</td>
                <td>
                  <div className="flex items-center gap-3 text-xs">
                    <form action={receiveTransfer.bind(null, t.id)}>
                      <button type="submit" className="text-brand-700 hover:underline">
                        Receive
                      </button>
                    </form>
                    <form action={cancelTransfer.bind(null, t.id)}>
                      <button type="submit" className="text-red-600 hover:underline">
                        Cancel
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
            {pending.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-stone-400">
                  Nothing in transit.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card overflow-x-auto">
        <h2 className="mb-3 font-medium">History</h2>
        <table className="table-base">
          <thead>
            <tr>
              <th>Item</th>
              <th>From → To</th>
              <th>Status</th>
              <th>Sent</th>
              <th>Received</th>
            </tr>
          </thead>
          <tbody>
            {history.map((t) => (
              <tr key={t.id}>
                <td>
                  {t.inventoryItem.sku} — {t.inventoryItem.name}
                </td>
                <td className="text-xs text-stone-500">
                  {t.fromBranch.name} → {t.toBranch.name}
                </td>
                <td>
                  <span className={`badge ${t.status === "RECEIVED" ? "bg-green-100 text-green-700" : "bg-stone-200 text-stone-600"}`}>
                    {t.status === "RECEIVED" ? "Received" : "Cancelled"}
                  </span>
                </td>
                <td className="text-xs text-stone-500">{formatDateTime(t.sentAt)}</td>
                <td className="text-xs text-stone-500">{t.receivedAt ? formatDateTime(t.receivedAt) : "—"}</td>
              </tr>
            ))}
            {history.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-stone-400">
                  No transfer history yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
