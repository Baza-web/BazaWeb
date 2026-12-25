import type { MarketOrder } from "@prisma/client";
import Link from "next/link";
import { GemflowMark } from "@/components/GemflowLogo";
import { asCurrency } from "@/lib/currency";
import { isOver, stateWords } from "@/lib/marketOrderRules";
import { shopOrders } from "@/lib/marketOrders";
import { ordersSession } from "@/lib/myShop";
import { formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Marketplace orders" };

const SHOWN = 300;

export default async function MarketOrdersPage() {
  const session = await ordersSession();
  if (!session) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const orders = await shopOrders(session.businessId, SHOWN);
  const now = new Date();
  const act = orders.filter((o) => !isOver(o, now) && stateWords(o, "SELLER", now).tone === "act");
  const wait = orders.filter((o) => !isOver(o, now) && stateWords(o, "SELLER", now).tone !== "act");
  const over = orders.filter((o) => isOver(o, now));
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="page-title">Marketplace orders</h1>
        <p className="mt-1 text-sm text-stone-600">Orders and offers from buyers on the marketplace. They pay you directly.</p>
      </div>
      {orders.length === 0 ? (
        <p className="card text-sm leading-relaxed text-stone-700">No orders yet. When a buyer orders a piece or makes an offer, it appears here and you get a notice.</p>
      ) : (
        <>
          <section aria-labelledby="act">
            <h2 id="act" className="section-title mb-3">
              Waiting for you
            </h2>
            {act.length > 0 ? <List orders={act} now={now} /> : <p className="card text-sm text-stone-600">Nothing to do at the moment.</p>}
          </section>
          {wait.length > 0 && (
            <section aria-labelledby="wait">
              <h2 id="wait" className="section-title mb-3">
                Waiting for the buyer
              </h2>
              <List orders={wait} now={now} />
            </section>
          )}
          {over.length > 0 && (
            <details className="card">
              <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Finished ({over.length})</summary>
              <List orders={over} now={now} plain />
            </details>
          )}
          {orders.length === SHOWN && <p className="text-sm text-stone-600">Showing the newest {SHOWN}.</p>}
        </>
      )}
    </div>
  );
}

function List({ orders, now, plain = false }: { orders: MarketOrder[]; now: Date; plain?: boolean }) {
  return (
    <ul className={plain ? "divide-y divide-stone-100" : "card divide-y divide-stone-100 !p-0"}>
      {orders.map((o) => (
        <li key={o.id}>
          <Link href={`/market-orders/${o.id}`} className={`flex items-center gap-4 py-4 hover:bg-stone-50 ${plain ? "" : "px-4"}`}>
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100 text-stone-400">
              {o.itemImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={o.itemImage} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <GemflowMark size={24} />
              )}
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-medium text-ink-900 [overflow-wrap:anywhere]">{o.itemName}</span>
              <span className="block text-stone-600 [overflow-wrap:anywhere]">
                Order {o.number}, {o.buyerName}, {o.buyerCountry}, {formatDate(o.createdAt)}
              </span>
              <span className="block">
                <strong className="font-semibold text-ink-900">{formatMoney(o.amount, asCurrency(o.currency))}</strong>
                <span className="ml-3 text-stone-700">{stateWords(o, "SELLER", now).title}</span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
