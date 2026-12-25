import Link from "next/link";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRecordSale, canCreateOrders } from "@/lib/rbac";
import { db } from "@/lib/db";
import { formatDateTime, formatMoney } from "@/lib/utils";
import { WhatsappLogo, WarningCircle, CheckCircle } from "@/components/icons";
import { dismissWhatsAppOrder } from "../sales/actions";
import {
  approveWhatsAppOrderUpdate,
  dismissWhatsAppOrderUpdate,
  sendDesignMockup,
  regenerateDesignMockup,
  dismissDesignRequest,
} from "./actions";
import { ORDER_STATUS_LABELS, ORDER_STATUS_STYLES } from "../orders/shared";
import { WHATSAPP_UPDATE_STATUSES } from "@/lib/ai";
import type { ExtractedOrder } from "@/lib/ai";

type UpdateExtractedJson = { orderNumber: string | null; status: string | null; note: string | null };
type DesignExtractedJson = { customerName: string | null; engravingText: string | null; metal: string | null; styleNotes: string | null };

export default async function WhatsAppOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles) && !canCreateOrders(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const showRecordSale = canRecordSale(session.roles);
  const showCreateOrder = canCreateOrders(session.roles);
  const { error, success } = await searchParams;

  const [orders, updateSuggestions, designRequests, openOrders] = await Promise.all([
    db.whatsAppInboundOrder.findMany({ where: { status: "PENDING", kind: "NEW_ORDER" }, orderBy: { receivedAt: "desc" } }),
    showCreateOrder
      ? db.whatsAppInboundOrder.findMany({
          where: { status: "PENDING", kind: "ORDER_UPDATE" },
          orderBy: { receivedAt: "desc" },
          include: { senderStaff: { select: { name: true } }, targetOrder: { select: { id: true, orderNumber: true, status: true } } },
        })
      : Promise.resolve([]),
    showCreateOrder
      ? db.whatsAppInboundOrder.findMany({ where: { status: "PENDING", kind: "DESIGN_REQUEST" }, orderBy: { receivedAt: "desc" } })
      : Promise.resolve([]),
    showCreateOrder
      ? db.order.findMany({
          where: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
          orderBy: { updatedAt: "desc" },
          take: 50,
          select: { id: true, orderNumber: true, productOrService: true },
        })
      : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="page-title flex items-center gap-2">
        <WhatsappLogo size={26} className="text-brand-500" aria-hidden="true" />
        WhatsApp Orders
      </h1>
      <p className="text-sm text-stone-500">
        Orders sent to the business WhatsApp number, read by AI and waiting for a staff member to review. Nothing
        here is ever saved automatically — pick one, check the details against the original message, choose a
        branch, and either record it as a sale (an existing stock item) or create a custom order (a bespoke piece
        to be made) yourself.
      </p>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
      {success && (
        <div role="status" aria-live="polite" className="flex items-start gap-2 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
          <CheckCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>{success}</p>
        </div>
      )}

      {showCreateOrder && updateSuggestions.length > 0 && (
        <div className="space-y-3">
          <h2 className="section-title">Order update suggestions</h2>
          <p className="text-sm text-stone-500">
            A staff member sent one of these over WhatsApp — review what it would change and apply it yourself.
            Nothing here is ever applied automatically.
          </p>
          {updateSuggestions.map((s) => {
            const extracted = s.extractedJson as unknown as UpdateExtractedJson;
            const proposedStatus = WHATSAPP_UPDATE_STATUSES.includes(extracted.status as (typeof WHATSAPP_UPDATE_STATUSES)[number])
              ? extracted.status
              : null;
            return (
              <div key={s.id} className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p>
                    <span className="font-medium">{s.senderStaff?.name ?? "A staff member"}</span>
                    <span className="text-stone-400"> · {formatDateTime(s.receivedAt)} · {s.fromPhone}</span>
                  </p>
                  {s.targetOrder && (
                    <span className={`badge ${ORDER_STATUS_STYLES[s.targetOrder.status]}`}>
                      Currently {ORDER_STATUS_LABELS[s.targetOrder.status]}
                    </span>
                  )}
                </div>
                {s.rawText && <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600">&quot;{s.rawText}&quot;</p>}

                <form action={approveWhatsAppOrderUpdate.bind(null, s.id)} className="space-y-3">
                  {!s.targetOrder ? (
                    <div>
                      <label className="label">
                        Which order? {extracted.orderNumber && (
                          <span className="text-stone-400">(couldn&apos;t match &quot;{extracted.orderNumber}&quot; to an open order)</span>
                        )}
                      </label>
                      <select name="targetOrderId" className="input" required defaultValue="">
                        <option value="" disabled>Select an order…</option>
                        {openOrders.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.orderNumber} — {o.productOrService.length > 40 ? `${o.productOrService.slice(0, 40)}…` : o.productOrService}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <p className="text-sm">
                      Order <span className="font-medium">{s.targetOrder.orderNumber}</span>
                    </p>
                  )}

                  <div>
                    <label className="label">Change status to</label>
                    <select name="status" className="input" defaultValue={proposedStatus ?? ""}>
                      <option value="">No status change — just add the note below</option>
                      {WHATSAPP_UPDATE_STATUSES.map((status) => (
                        <option key={status} value={status}>{ORDER_STATUS_LABELS[status]}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Note (added to the order either way)</label>
                    <textarea name="note" className="input" rows={2} defaultValue={extracted.note ?? ""} />
                  </div>

                  <div className="flex gap-2">
                    <button type="submit" className="btn-primary text-sm">Apply</button>
                    <button
                      type="submit"
                      formAction={dismissWhatsAppOrderUpdate.bind(null, s.id)}
                      className="btn-secondary text-sm"
                    >
                      Dismiss
                    </button>
                  </div>
                </form>
              </div>
            );
          })}
        </div>
      )}

      {showCreateOrder && designRequests.length > 0 && (
        <div className="space-y-3">
          <h2 className="section-title">Custom design requests</h2>
          <p className="text-sm text-stone-500">
            A customer asked for a custom name necklace/engraving and AI generated a mockup. Check it against what
            they asked for before sending anything back — nothing here is ever sent to a customer automatically.
          </p>
          {designRequests.map((r) => {
            const extracted = r.extractedJson as unknown as DesignExtractedJson;
            return (
              <div key={r.id} className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <p>
                    <span className="font-medium">{extracted.customerName ?? "Unknown customer"}</span>
                    <span className="text-stone-400"> · {formatDateTime(r.receivedAt)} · {r.fromPhone}</span>
                  </p>
                </div>
                {r.rawText && <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600">&quot;{r.rawText}&quot;</p>}

                <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                  {r.mockupImagePath ? (
                    <img src={r.mockupImagePath} alt="AI-generated necklace mockup" className="h-40 w-40 rounded-lg border border-stone-200 object-cover" />
                  ) : (
                    <div className="flex h-40 w-40 items-center justify-center rounded-lg border border-dashed border-stone-300 text-center text-xs text-stone-400">
                      No mockup yet — set GOOGLE_AI_API_KEY, or regenerate below.
                    </div>
                  )}
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <dt className="text-stone-400">Engraving</dt>
                    <dd>{extracted.engravingText ?? "—"}</dd>
                    <dt className="text-stone-400">Metal</dt>
                    <dd>{extracted.metal ?? "—"}</dd>
                    <dt className="text-stone-400">Style notes</dt>
                    <dd className="col-span-2">{extracted.styleNotes ?? "—"}</dd>
                  </dl>
                </div>

                <form action={regenerateDesignMockup.bind(null, r.id)} className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <label className="label">Extra instructions for a re-roll (optional)</label>
                    <input name="extraInstructions" className="input" placeholder="e.g. bigger pendant, cursive font" />
                  </div>
                  <button type="submit" className="btn-secondary text-sm">Regenerate</button>
                </form>

                <div className="flex gap-2">
                  <form action={sendDesignMockup.bind(null, r.id)}>
                    <button type="submit" className="btn-primary text-sm" disabled={!r.mockupImagePath}>
                      Send to customer
                    </button>
                  </form>
                  <form action={dismissDesignRequest.bind(null, r.id)}>
                    <button type="submit" className="btn-secondary text-sm">Dismiss</button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="card">
        {orders.length === 0 ? (
          <p className="text-sm text-stone-400">No pending WhatsApp orders right now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>From</th>
                  <th>Customer guess</th>
                  <th>Order ref</th>
                  <th>Summary</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const extracted = order.extractedJson as unknown as ExtractedOrder;
                  const itemCount = extracted.items?.length ?? 0;
                  return (
                    <tr key={order.id}>
                      <td className="text-xs text-stone-500 whitespace-nowrap">{formatDateTime(order.receivedAt)}</td>
                      <td className="whitespace-nowrap">{order.fromPhone}</td>
                      <td>{order.customerNameGuess ?? <span className="text-stone-400">Unknown</span>}</td>
                      <td>{order.externalOrderNumber ?? <span className="text-stone-400">—</span>}</td>
                      <td className="max-w-xs">
                        <p className="text-sm">
                          {itemCount > 0 ? `${itemCount} item${itemCount === 1 ? "" : "s"}` : "No items detected"}
                          {extracted.amountPaid ? ` · Paid ${formatMoney(extracted.amountPaid)}` : ""}
                        </p>
                        {order.rawText && <p className="text-xs text-stone-400 truncate">{order.rawText}</p>}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="flex flex-wrap gap-2">
                          {showRecordSale && (
                            <Link href={`/sales/new?whatsappOrderId=${order.id}`} className="btn-primary text-xs">
                              Record sale
                            </Link>
                          )}
                          {showCreateOrder && (
                            <Link href={`/orders/new?whatsappOrderId=${order.id}`} className="btn-secondary text-xs">
                              Custom order
                            </Link>
                          )}
                          <form action={dismissWhatsAppOrder.bind(null, order.id)}>
                            <button type="submit" className="btn-secondary text-xs">Dismiss</button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
