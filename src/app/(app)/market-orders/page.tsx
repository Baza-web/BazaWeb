import type { MarketOrder } from "@prisma/client";
import Link from "next/link";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { db } from "@/lib/db";
import { asCurrency } from "@/lib/currency";
import { isOver, stateWords } from "@/lib/marketOrderRules";
import { ownReviews, shopRatings } from "@/lib/marketTrust";
import { RETURN_DAYS, RETURN_NOTE_LENGTH, STAR_WORDS, ratingWords, returnWords, type ReturnRules } from "@/lib/marketTrustRules";
import { shopOrders } from "@/lib/marketOrders";
import { ordersSession } from "@/lib/myShop";
import { formatDate, formatMoney } from "@/lib/utils";

import { saveReturnRules } from "./actions";

export const metadata = { title: "Marketplace orders" };

const SHOWN = 300;

export default async function MarketOrdersPage() {
  const session = await ordersSession();
  if (!session) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [orders, reviews, ratings, rules] = await Promise.all([
    shopOrders(session.businessId, SHOWN),
    ownReviews(session.businessId),
    shopRatings([session.businessId]),
    db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { returnDays: true, returnShopPays: true, returnNote: true } }),
  ]);
  const rating = ratings.get(session.businessId);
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

      {reviews.length > 0 && (
        <section aria-labelledby="reviews">
          <h2 id="reviews" className="section-title mb-1">
            What buyers say
          </h2>
          <p className="mb-3 text-sm text-stone-600">{rating ? ratingWords(rating) : "Buyers see no reviews at the moment."}</p>
          <ul className="card divide-y divide-stone-100 !p-0">
            {reviews.map((r) => (
              <li key={r.id}>
                <Link href={`/market-orders/${r.orderId}#review`} className="block px-4 py-4 text-sm hover:bg-stone-50">
                  <span className="font-medium text-ink-900">
                    {r.stars} of 5, {STAR_WORDS[r.stars].toLowerCase()}
                  </span>
                  <span className="ml-3 text-stone-600">{r.hiddenAt ? "Hidden by our team" : r.answer ? "You answered" : "Not answered"}</span>
                  {r.body && <span className="mt-1 line-clamp-2 block text-stone-700 [overflow-wrap:anywhere]">{r.body}</span>}
                  <span className="mt-1 block text-stone-600 [overflow-wrap:anywhere]">
                    {r.order.itemName}, {formatDate(r.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Returns rules={rules} />
    </div>
  );
}

/** The one place where a shop, free or not, says what happens when a buyer wants to send a piece back. */
function Returns({ rules }: { rules: ReturnRules }) {
  return (
    <section id="returns" className="card scroll-mt-4" aria-labelledby="returns-title">
      <h2 id="returns-title" className="section-title">
        When a buyer wants to send a piece back
      </h2>
      <p className={`mb-4 mt-2 text-sm leading-relaxed ${rules.returnDays === null ? "font-medium text-amber-800" : "text-stone-700"}`}>
        {rules.returnDays === null ? "You haven't said yet, and buyers are told so. A clear answer helps them to buy." : `Buyers read: “${returnWords(rules)}”`}
      </p>
      <FieldForm key={JSON.stringify(rules)} action={saveReturnRules} submit="Save" pending="Saving…" className="public-form space-y-4" buttonClassName="btn-primary min-h-[44px]" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        <div>
          <label className="label" htmlFor="returnDays">
            How long they have
          </label>
          <select id="returnDays" name="returnDays" required defaultValue={rules.returnDays ?? ""} className="input max-w-xs" aria-describedby="returnDays-problem">
            <option value="" disabled>
              Choose
            </option>
            {RETURN_DAYS.map((d) => (
              <option key={d} value={d}>
                {d === 0 ? "No returns" : `${d} days after it arrives`}
              </option>
            ))}
          </select>
          <FieldError name="returnDays" />
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
          <input type="checkbox" name="returnShopPays" defaultChecked={rules.returnShopPays} className="h-5 w-5 shrink-0 rounded border-stone-300" />
          I pay for the parcel back. Not ticked: the buyer pays.
        </label>
        <div>
          <label className="label" htmlFor="returnNote">
            Anything else buyers must know
          </label>
          <textarea id="returnNote" name="returnNote" rows={2} maxLength={RETURN_NOTE_LENGTH} defaultValue={rules.returnNote ?? ""} className="input" placeholder="For example: with the lab report, and not set into jewellery." />
        </div>
        <p className="text-sm text-stone-600">Orders you have already keep the rules they were made with. In some countries, for example in the EU and the UK, the law gives online buyers a right to send things back, whatever you write here.</p>
      </FieldForm>
    </section>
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
