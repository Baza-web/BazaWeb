import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ShopifyOrder } from "@prisma/client";
import { CheckCircle, WarningCircle } from "@/components/icons";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { asCurrency } from "@/lib/currency";
import { db } from "@/lib/db";
import { canConnectShopify, canRecordSale } from "@/lib/rbac";
import { moneyState, paidState, pieceTrouble, whatChanged, type OrderLine, type StockPiece } from "@/lib/shopifyOrderRules";
import { finderFor, linesOf, linkOf, maySeeOrders, waitingOrders } from "@/lib/shopifyOrders";
import { EVERY_MINUTES } from "@/lib/shopifyShelf";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { bringBack, changeSeen, checkNow, putAside } from "./actions";

export const metadata = { title: "Shopify orders" };
export const maxDuration = 120;

const PAID = { PAID: ["Paid", "bg-green-100 text-green-800"], PARTIAL: ["Partly paid", "bg-amber-100 text-amber-800"], UNPAID: ["Not paid yet", "bg-red-50 text-red-700"] } as const;
const MOST = 50;

export default async function ShopifyOrdersPage() {
  const session = await requireSessionOrRedirect();
  const link = await linkOf(session.businessId);
  if (!maySeeOrders(session, link)) {
    return <p className="text-sm text-stone-600">{canRecordSale(session.roles) && link ? "These orders belong to another branch." : "You don't have access to this page."}</p>;
  }
  const mayConnect = canConnectShopify(session.roles);
  if (!link) {
    if (mayConnect) redirect("/shopify-orders/connect");
    return <p className="text-sm text-stone-600">No Shopify store is connected. An Owner or Admin can do that.</p>;
  }

  const waitingWhere = waitingOrders(session.businessId);
  const invoice = { sale: { select: { id: true, invoiceNumber: true } } } as const;
  const [waiting, count, withInvoice, aside] = await Promise.all([
    db.shopifyOrder.findMany({ where: waitingWhere, orderBy: { orderedAt: "desc" }, take: MOST }),
    db.shopifyOrder.count({ where: waitingWhere }),
    db.shopifyOrder.findMany({ where: { saleId: { not: null } }, orderBy: { orderedAt: "desc" }, take: 300, include: invoice }),
    db.shopifyOrder.findMany({ where: { saleId: null, dismissedAt: { not: null } }, orderBy: { dismissedAt: "desc" }, take: 20, include: { dismissedBy: { select: { name: true } } } }),
  ]);
  const find = await finderFor(session.businessId, waiting);
  const changed = withInvoice.filter((o) => o.okState !== null && moneyState(o) !== o.okState);
  // What is paid needs its invoice first.
  const unpaid = waiting.filter((o) => paidState(o) === "UNPAID");
  const paid = waiting.filter((o) => paidState(o) !== "UNPAID");

  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="page-title mr-auto">Shopify orders</h1>
          {mayConnect && (
            <Link href="/shopify-orders/connect" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
              Connection
            </Link>
          )}
        </div>
        <p className="text-sm leading-relaxed text-stone-600">
          Orders from {link.storeName}. Press Add to Sales to write the invoice: it takes the piece out of stock and puts the money in your books. Nothing goes into Sales by itself.
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-stone-600">
            {link.checkedAt ? `Last checked ${formatDateTime(link.checkedAt)}` : "Not checked yet"}, then every {EVERY_MINUTES} minutes.
          </p>
          <SupportForm action={checkNow} submit="Check now" pending="Asking Shopify…" done="Up to date." secondary>
            {null}
          </SupportForm>
        </div>
      </div>

      {link.problem && (
        <Notice>
          New orders can&apos;t come in at the moment. {link.problem} {!mayConnect && "Tell an Owner or Admin."}
        </Notice>
      )}
      {link.noBuyers && mayConnect && (
        <p className="text-sm leading-relaxed text-stone-600">
          Shopify doesn&apos;t give us the buyers&apos; names, so you type them with each sale. <Link href="/shopify-orders/connect#names" className="font-medium text-brand-700 underline underline-offset-4">How to change that</Link>
        </p>
      )}

      {changed.length > 0 && (
        <section className="space-y-3" aria-labelledby="changed">
          <h2 id="changed" className="section-title">Look at these invoices</h2>
          {changed.map((o) => (
            <article key={o.id} className="card space-y-3 border-amber-300">
              <Head o={o} />
              <p className="flex gap-2 text-sm leading-relaxed text-amber-900">
                <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                {whatChanged(o, o.okState!)}
              </p>
              <div className="flex flex-wrap items-start gap-3">
                <Link href={`/sales/${o.sale!.id}`} className="btn-primary min-h-[44px]">
                  Open invoice {o.sale!.invoiceNumber}
                </Link>
                <SupportForm action={changeSeen.bind(null, o.id, moneyState(o))} submit="It's done" pending="Saving…" secondary>
                  {null}
                </SupportForm>
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="space-y-3" aria-labelledby="waiting">
        <h2 id="waiting" className="section-title">Waiting for an invoice{count > 0 && ` (${count})`}</h2>
        {count === 0 && (
          <p className="card flex items-center gap-2 text-sm text-stone-700">
            <CheckCircle size={18} className="shrink-0 text-green-700" aria-hidden="true" />
            All orders since {formatDate(link.startAt)} are in Sales.
          </p>
        )}
        {paid.map((o) => <Waiting key={o.id} o={o} find={find} />)}
        {unpaid.length > 0 && (
          <>
            <h3 className="pt-2 text-sm font-medium text-ink-900">Not paid yet</h3>
            <p className="text-sm text-stone-600">Wait for the money, or add it now if you have sent the piece: the invoice then says unpaid.</p>
            {unpaid.map((o) => <Waiting key={o.id} o={o} find={find} />)}
          </>
        )}
        {count > MOST && <p className="text-sm text-stone-600">These are the newest {MOST}. The next ones come up as you add these.</p>}
      </section>

      {aside.length > 0 && (
        <details className="card">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-ink-900">Put aside ({aside.length})</summary>
          <ul className="divide-y divide-stone-100">
            {aside.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
                <p className="mr-auto min-w-0 text-stone-700 [overflow-wrap:anywhere]">
                  <span className="font-medium text-ink-900">{o.name}</span>, {formatMoney(o.total, asCurrency(o.currency))}. Put aside {o.dismissedBy && `by ${o.dismissedBy.name} `}on {formatDate(o.dismissedAt!)}
                </p>
                <SupportForm action={bringBack.bind(null, o.id)} submit="Bring back" pending="Saving…" secondary>
                  {null}
                </SupportForm>
              </li>
            ))}
          </ul>
        </details>
      )}

      {withInvoice.length > 0 && (
        <details className="card">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-ink-900">In Sales already</summary>
          <ul className="divide-y divide-stone-100">
            {withInvoice.slice(0, 30).map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-4 text-sm text-stone-700">
                <p className="mr-auto py-2">
                  <span className="font-medium text-ink-900">{o.name}</span>, {formatDate(o.orderedAt)}, {formatMoney(o.total, asCurrency(o.currency))}
                </p>
                <Link href={`/sales/${o.sale!.id}`} className="inline-flex min-h-[44px] items-center font-medium text-brand-700 hover:underline">
                  {o.sale!.invoiceNumber}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800">
      <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Head({ o }: { o: ShopifyOrder }) {
  const [label, colour] = o.refunded > 0 && paidState(o) === "UNPAID" ? ["Paid back", "bg-stone-100 text-stone-700"] : PAID[paidState(o)];
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
      <div className="mr-auto min-w-0">
        <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">
          {o.name}
          {o.buyerName && `, ${o.buyerName}`}
        </p>
        <p className="text-sm text-stone-600">
          {formatDateTime(o.orderedAt)}
          {o.buyerPhone && `, ${o.buyerPhone}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {o.fromMarket && <span className="badge bg-brand-50 text-brand-700">Marketplace</span>}
        <span className={`badge ${colour}`}>{label}</span>
        <p className="font-semibold text-ink-900">{formatMoney(o.total, asCurrency(o.currency))}</p>
      </div>
    </div>
  );
}

function Waiting({ o, find }: { o: ShopifyOrder; find: (line: OrderLine) => StockPiece | null }) {
  const currency = asCurrency(o.currency);
  return (
    <article className="card space-y-3" aria-label={`Order ${o.name}`}>
      <Head o={o} />
      <ul className="space-y-2 border-t border-stone-100 pt-3 text-sm">
        {linesOf(o).map((l, i) => {
          const piece = find(l);
          const trouble = pieceTrouble(piece, l.quantity);
          return (
            <li key={i}>
              <div className="flex gap-4">
                <p className="mr-auto min-w-0 text-ink-900 [overflow-wrap:anywhere]">
                  {l.quantity > 1 && `${l.quantity} × `}
                  {l.title}
                  {l.choice && `, ${l.choice}`}
                </p>
                <p className="shrink-0 text-stone-700">{formatMoney(l.paidEach * l.quantity, currency)}</p>
              </div>
              {l.wishes.map((w, n) => <p key={n} className="text-stone-600 [overflow-wrap:anywhere]">{w}</p>)}
              <p className={trouble ? "text-amber-800" : "text-stone-600"}>{trouble ? `Look: ${trouble}` : `${piece!.sku} in your stock`}</p>
            </li>
          );
        })}
      </ul>
      {(o.delivery > 0 || o.tax > 0) && (
        <p className="text-sm text-stone-600">
          {[o.delivery > 0 && `Delivery ${formatMoney(o.delivery, currency)}`, o.tax > 0 && `Tax ${formatMoney(o.tax, currency)}`].filter(Boolean).join(", ")}
        </p>
      )}
      {o.note && <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">Note: {o.note}</p>}
      <div className="flex flex-wrap items-start gap-3">
        <Link href={`/sales/new?shopifyOrderId=${o.id}`} className="btn-primary min-h-[44px]">
          Add to Sales
        </Link>
        <SupportForm action={putAside.bind(null, o.id)} submit="No invoice needed" pending="Saving…" secondary>
          {null}
        </SupportForm>
      </div>
    </article>
  );
}
