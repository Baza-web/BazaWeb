import { canOpen } from "@/lib/tools";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canRecordSale } from "@/lib/rbac";
import { shopifyMenu } from "@/lib/shopifyOrders";
import { formatMoney, formatDate } from "@/lib/utils";
import { Plus } from "@phosphor-icons/react/ssr";
import { PhoneFold } from "@/components/PhoneFold";
import { PrintButton } from "@/components/PrintButton";
import { ExportButton } from "@/components/ExportButton";

const PAYMENT_COLORS: Record<string, string> = {
  PAID: "bg-green-100 text-green-700",
  PARTIAL: "bg-amber-100 text-amber-700",
  UNPAID: "bg-red-50 text-red-700",
};

export default async function SalesPage() {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const sales = await db.sale.findMany({
    where: branchScope(session),
    include: {
      customer: true,
      branch: true,
      staff: true,
      orders: { select: { id: true, orderNumber: true, currentDeadline: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const shopify = canOpen(session.tools, "/shopify-orders") ? await shopifyMenu(session) : null;

  // A shop that doesn't use orders shouldn't read two columns of dashes.
  const withOrders = sales.some((s) => s.orders.length > 0);

  return (
    <div className="list-page space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title mr-auto">Sales</h1>
        <PhoneFold label="More" picks className="flex flex-wrap gap-2">
          <ExportButton href="/api/export/sales" />
          <PrintButton selector="#sales-table" />
        </PhoneFold>
          {shopify && (
            <Link href="/shopify-orders" className="btn-secondary max-sm:min-h-[44px] print:hidden">
              {shopify.waiting > 0 ? `Shopify orders (${shopify.waiting})` : "Shopify orders"}
            </Link>
          )}
          {canRecordSale(session.roles) && (
            <Link href="/sales/new" className="btn-primary max-sm:min-h-[44px] print:hidden">
              <Plus size={16} aria-hidden="true" />
              New sale
            </Link>
          )}
      </div>

      <div className="print-report-header">
        <h2 className="font-display text-xl font-semibold">Sales report</h2>
        <p className="text-sm text-stone-500">Printed {formatDate(new Date())} — {sales.length} sale(s)</p>
      </div>

      <div id="sales-table" className="card phone-rows overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th className="w-8 print:hidden">
                <span className="sr-only">Include in print</span>
              </th>
              <th>Invoice</th>
              {withOrders && <th className="whitespace-nowrap">Order No</th>}
              <th>Date</th>
              <th>Customer</th>
              <th>Branch</th>
              <th>Sold by</th>
              {withOrders && <th>Deadline</th>}
              <th>Total</th>
              <th>Payment</th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s) => {
              const order = s.orders[0];
              return (
                <tr key={s.id} data-print-row>
                  <td className="p-tick print:hidden">
                    <input
                      type="checkbox"
                      data-print-checkbox
                      defaultChecked
                      className="h-4 w-4 rounded border-stone-300"
                      aria-label={`Include invoice ${s.invoiceNumber} in print`}
                    />
                  </td>
                  <td className="p-hide whitespace-nowrap">
                    <Link href={`/sales/${s.id}`} className="text-[13px] text-brand-700 hover:underline print:text-ink-900 print:no-underline">
                      {s.invoiceNumber}
                    </Link>
                  </td>
                  {withOrders && (
                    <td className="p-hide whitespace-nowrap">
                      {order && !canOpen(session.tools, "/orders") ? (
                        order.orderNumber
                      ) : order ? (
                        <Link href={`/orders/${order.id}`} className="text-brand-700 hover:underline print:text-ink-900 print:no-underline">
                          {order.orderNumber}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  )}
                  <td className="p-hide whitespace-nowrap">{formatDate(s.createdAt)}</td>
                  <td className="p-main">
                    <span className="max-sm:hidden print:inline">{s.customer?.name ?? "Walk-in"}</span>
                    <span className="block sm:hidden print:hidden">
                      <Link href={`/sales/${s.id}`} className="p-open font-medium text-ink-900 [overflow-wrap:anywhere]">{s.customer?.name ?? "Walk-in"}</Link>
                      <span className="mt-0.5 block text-[13px] leading-snug text-stone-600">{formatDate(s.createdAt)}, sold by {s.staff.name}</span>
                      <span className="block text-[13px] leading-snug text-stone-500 [overflow-wrap:anywhere]">{s.invoiceNumber}</span>
                    </span>
                  </td>
                  <td className="p-hide">{s.branch.name}</td>
                  <td className="p-hide">{s.staff.name}</td>
                  {withOrders && <td className="p-hide whitespace-nowrap">{order ? formatDate(order.currentDeadline) : "—"}</td>}
                  <td className="p-end whitespace-nowrap max-sm:font-semibold">{formatMoney(s.total, session.currency)}</td>
                  <td className="p-end">
                    <span className={`badge ${PAYMENT_COLORS[s.paymentStatus]}`}>{s.paymentStatus}</span>
                  </td>
                </tr>
              );
            })}
            {sales.length === 0 && (
              <tr>
                <td colSpan={withOrders ? 10 : 8} className="py-6 text-center text-stone-400">
                  No sales recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
