import { notFound } from "next/navigation";
import { validCertificatesByItem } from "@/lib/gemlabViews";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canDeleteOrRequest, canRecordSale } from "@/lib/rbac";
import { formatMoney, formatDateTime, formatDate } from "@/lib/utils";
import { asCurrency, formatRate } from "@/lib/currency";
import { ratesForBusiness } from "@/lib/exchangeRates";
import { rateNumbers } from "@/lib/rateMath";
import { outstandingOf, type OpenSale } from "@/lib/saleMoney";
import { SalePaymentForm } from "@/components/SalePaymentForm";
import { PrintButton } from "@/components/PrintButton";
import { DeleteRecordButton } from "@/components/DeleteRecordButton";
import { CancelRequestButton } from "@/components/CancelRequestButton";
import { withdrawEditRequest } from "../../edit-requests/actions";
import {
  deleteSalePermanently,
  updateSale,
  addSaleInstallment,
  removeSaleInstallment,
} from "../actions";

const PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"] as const;

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  const { id } = await params;

  const sale = await db.sale.findFirst({
    where: { id, ...branchScope(session) },
    include: {
      customer: true,
      branch: true,
      booth: { select: { id: true, name: true } },
      staff: true,
      items: { include: { inventoryItem: true } },
      payments: { include: { recordedBy: true }, orderBy: { paidAt: "desc" } },
      installments: { orderBy: { dueDate: "asc" } },
    },
  });
  if (!sale) notFound();

  const canRecord = canRecordSale(session.roles);
  // The customer knows the business, not "Main Branch". A branch that already carries the name stands alone.
  const sellerName = sale.branch.name.toLowerCase().includes(session.businessName.toLowerCase()) ? sale.branch.name : session.businessName;
  // The invoice shows the currency the customer was charged in; the books' own figures are added for staff only.
  const openSale: OpenSale = {
    total: sale.total,
    amountPaid: sale.amountPaid,
    currency: sale.currency ? asCurrency(sale.currency) : null,
    exchangeRate: sale.exchangeRate,
    totalInCurrency: sale.totalInCurrency,
    paidInCurrency: sale.paidInCurrency,
  };
  const owed = outstandingOf(openSale, session.currency);
  const outstanding = owed.amount;
  const money = (amount: number) => formatMoney(amount, owed.currency);
  const invoice = openSale.currency
    ? {
        subtotal: sale.items.reduce((sum, i) => sum + (i.priceInCurrency ?? 0) * i.quantity, 0),
        discount: sale.discountInCurrency ?? 0,
        tax: sale.taxInCurrency ?? 0,
        total: sale.totalInCurrency ?? 0,
        paid: sale.paidInCurrency ?? 0,
      }
    : { subtotal: sale.subtotal, discount: sale.discount, tax: sale.tax, total: sale.total, paid: sale.amountPaid };

  const [pendingEdit, customers, brands, certificatesByItem, rateTable] = await Promise.all([
    db.editRequest.findFirst({ where: { entityType: "SALE", entityId: sale.id, status: "PENDING" } }),
    canDeleteOrRequest(session.roles)
      ? db.customer.findMany({ where: { branchId: sale.branchId }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    canDeleteOrRequest(session.roles) ? db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    // Valid GRL certificates for the items on this invoice — from the ERP's stored copy, never fetched live.
    validCertificatesByItem(session.businessId, sale.items.map((item) => item.inventoryItemId)),
    ratesForBusiness(session.businessId, session.currency),
  ]);

  return (
    <div className="max-w-2xl space-y-6 print:max-w-full">
      {pendingEdit && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 print:hidden">
          <p className="font-medium">An edit is awaiting Owner approval</p>
          <p className="mt-1 text-amber-700">
            {pendingEdit.fieldSummary} — requested {new Date(pendingEdit.createdAt).toLocaleDateString()}. No
            further edits can be made to this sale until that request is approved or rejected.
          </p>
          {pendingEdit.requestedById === session.staffId && (
            <CancelRequestButton onCancel={withdrawEditRequest.bind(null, pendingEdit.id)} />
          )}
        </div>
      )}

      <div className="card customer-paper">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="page-title">{sellerName}</h1>
            {sellerName !== sale.branch.name && <p className="text-sm text-stone-600">{sale.branch.name}</p>}
            <p className="text-sm text-stone-500">Invoice {sale.invoiceNumber}</p>
          </div>
          <div className="text-right text-sm text-stone-500">
            <p>{formatDateTime(sale.createdAt)}</p>
            <p>Sold by {sale.staff.name}</p>
            {sale.booth && <p>At {sale.booth.name}</p>}
          </div>
        </div>

        <div className="mb-6">
          <p className="text-xs text-stone-500">Billed to</p>
          <p className="font-medium">{sale.customer?.name ?? "Walk-in customer"}</p>
          {sale.customer?.phone && <p className="text-sm text-stone-500">{sale.customer.phone}</p>}
        </div>

        <div className="mb-4 overflow-x-auto">
        <table className="table-base two-line-rows">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Line total</th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item) => (
              <tr key={item.id}>
                <td>
                  {item.inventoryItem.sku} — {item.inventoryItem.name}
                  {(certificatesByItem.get(item.inventoryItemId) ?? []).map((certificate) => (
                    <p key={certificate.certificateNumber} className="mt-0.5 text-xs text-stone-600">
                      {certificate.laboratoryName} certificate{" "}
                      <span className="font-mono font-medium text-ink-900">{certificate.certificateNumber}</span>
                      {certificate.verificationUrl && (
                        <>
                          {" · "}
                          <a
                            href={certificate.verificationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-brand-700 underline underline-offset-2 hover:no-underline print:hidden"
                          >
                            Verify online
                            <span className="sr-only"> (opens the lab&apos;s website in a new tab)</span>
                          </a>
                          {/* On paper a link can't be clicked — print the address itself instead. */}
                          <span className="hidden [overflow-wrap:anywhere] print:inline">
                            verify at {certificate.verificationUrl}
                          </span>
                        </>
                      )}
                    </p>
                  ))}
                </td>
                <td>{item.quantity}<span className="sm:hidden print:hidden"> ×</span></td>
                <td>{money(item.priceInCurrency ?? item.priceEach)}</td>
                <td className="whitespace-nowrap">{money((item.priceInCurrency ?? item.priceEach) * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        <div className="ml-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{money(invoice.subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>Discount</span>
            <span>-{money(invoice.discount)}</span>
          </div>
          <div className="flex justify-between">
            <span>Tax</span>
            <span>{money(invoice.tax)}</span>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <span>Total</span>
            <span>{money(invoice.total)}</span>
          </div>
          <div className="flex justify-between text-stone-500">
            <span>Paid ({sale.paymentMethod.replace("_", " ")})</span>
            <span>{money(invoice.paid)}</span>
          </div>
          <div className="flex justify-between font-medium">
            <span>Balance</span>
            <span>{money(outstanding)}</span>
          </div>
        </div>

        {openSale.currency && sale.exchangeRate !== null && (
          <p className="mt-4 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600 print:hidden">
            In your books: {formatMoney(sale.total, session.currency)}, at 1 {openSale.currency} = {formatRate(sale.exchangeRate)}{" "}
            {session.currency}.
            {sale.exchangeDifference !== 0 &&
              ` Later payments came in at another rate: ${formatMoney(Math.abs(sale.exchangeDifference), session.currency)} exchange ${sale.exchangeDifference > 0 ? "gain" : "loss"}.`}
          </p>
        )}

        {sale.notes && (
          <p className="mt-4 border-t border-stone-100 pt-3 text-sm text-stone-500">{sale.notes}</p>
        )}
      </div>

      <div className="card print:hidden">
        <h2 className="mb-3 font-medium">Payment history</h2>
        {sale.payments.length === 0 ? (
          <p className="text-sm text-stone-400">No payments logged yet.</p>
        ) : (
          <div className="mb-4 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Date</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Reference</th>
                <th>Recorded by</th>
              </tr>
            </thead>
            <tbody>
              {sale.payments.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">{formatDateTime(p.paidAt)}</td>
                  <td className="whitespace-nowrap">
                    {p.currency && p.amountInCurrency !== null ? formatMoney(p.amountInCurrency, asCurrency(p.currency)) : formatMoney(p.amount, session.currency)}
                    {p.currency && p.exchangeRate !== null && (
                      <span className="block text-xs text-stone-500">at {formatRate(p.exchangeRate)}</span>
                    )}
                  </td>
                  <td className="text-xs text-stone-500">{p.method.replace("_", " ")}</td>
                  <td className="text-xs text-stone-500">{p.reference ?? "—"}</td>
                  <td className="text-xs text-stone-500">{p.recordedBy.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}

        {canRecord && outstanding > 0 && (
          <SalePaymentForm
            // A new payment changes the balance: start the form afresh from it.
            key={`${sale.amountPaid}-${sale.paidInCurrency}`}
            saleId={sale.id}
            sale={openSale}
            book={session.currency}
            rates={rateNumbers(rateTable)}
            ratesFrom={rateTable.day ? formatDate(rateTable.day) : null}
            defaultMethod={sale.paymentMethod}
          />
        )}
        {canRecord && outstanding <= 0 && <p className="text-sm text-green-700">Paid in full.</p>}
      </div>

      {canRecord && (
        <div className="card print:hidden">
          <h2 className="mb-3 font-medium">Installment schedule</h2>
          <p className="mb-3 text-xs text-stone-500">
            A plan for reference only — e.g. for a layaway piece. Actual payments still go through Payment
            history above regardless of what&apos;s scheduled here.
          </p>
          {sale.installments.length === 0 ? (
            <p className="mb-3 text-sm text-stone-400">No installments scheduled.</p>
          ) : (
            <table className="table-base mb-4">
              <thead>
                <tr>
                  <th>Due</th>
                  <th>Amount</th>
                  <th>Note</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {sale.installments.map((inst) => (
                  <tr key={inst.id}>
                    <td>{formatDate(inst.dueDate)}</td>
                    <td>{money(inst.amount)}</td>
                    <td className="text-xs text-stone-500">{inst.note ?? "—"}</td>
                    <td>
                      <form action={removeSaleInstallment.bind(null, inst.id)}>
                        <button type="submit" className="text-xs text-red-600 hover:underline">
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <form action={addSaleInstallment.bind(null, sale.id)} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label">Due date</label>
              <input className="input" type="date" name="dueDate" required />
            </div>
            <div>
              <label className="label">Amount</label>
              <input className="input w-32" type="number" step="0.01" min="0.01" name="amount" required />
            </div>
            <div>
              <label className="label">Note (optional)</label>
              <input className="input" type="text" name="note" placeholder="e.g. 2nd of 3" />
            </div>
            <button type="submit" className="btn-secondary">
              Add installment
            </button>
          </form>
        </div>
      )}

      {canDeleteOrRequest(session.roles) && (
        <div className="card print:hidden">
          <h2 className="mb-3 font-medium">Edit sale</h2>
          <form action={updateSale.bind(null, sale.id)} className="space-y-3">
            <fieldset disabled={!!pendingEdit} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">Customer</label>
                  <select className="input" name="customerId" defaultValue={sale.customerId ?? ""}>
                    <option value="">Walk-in customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Brand</label>
                  <select className="input" name="brandId" defaultValue={sale.brandId ?? ""}>
                    <option value="">No specific brand</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Discount ({owed.currency})</label>
                  <input className="input" type="number" step="0.01" min="0" name="discount" defaultValue={invoice.discount} />
                </div>
                <div>
                  <label className="label">Amount paid ({owed.currency})</label>
                  <input className="input" type="number" step="0.01" min="0" name="amountPaid" defaultValue={invoice.paid} />
                </div>
                <div>
                  <label className="label">Payment method</label>
                  <select className="input" name="paymentMethod" defaultValue={sale.paymentMethod}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Notes</label>
                <textarea className="input" name="notes" defaultValue={sale.notes ?? ""} rows={2} />
              </div>
              <button type="submit" className="btn-primary">
                Save changes
              </button>
              {session.role !== "OWNER" && (
                <p className="text-xs text-stone-400">
                  Items and subtotal can&apos;t be edited here — saving will send this for an Owner to approve
                  before it takes effect.
                </p>
              )}
            </fieldset>
          </form>
        </div>
      )}

      <div className="flex items-center gap-4 print:hidden">
        <PrintButton label="Print invoice" />
        {canDeleteOrRequest(session.roles) && (
          <DeleteRecordButton
            action={deleteSalePermanently.bind(null, sale.id)}
            label="sale"
            isOwner={session.role === "OWNER"}
            redirectTo="/sales"
            confirmMessage={`Permanently delete invoice ${sale.invoiceNumber}? This restores the sold stock and removes its income entry — this can't be undone.`}
            requestMessage={`Request permanent deletion of invoice ${sale.invoiceNumber}? An Owner will need to approve it before anything happens.`}
          />
        )}
      </div>
    </div>
  );
}
