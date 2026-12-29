import Link from "next/link";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { db } from "@/lib/db";
import { asCurrency } from "@/lib/currency";
import { isOver, stateWords } from "@/lib/marketOrderRules";
import { ownReviews, shopRatings } from "@/lib/marketTrust";
import { RETURN_DAYS, RETURN_NOTE_LENGTH, STAR_WORDS, ratingWords, returnWords, type ReturnRules } from "@/lib/marketTrustRules";
import { payPlans, termsFor, type ShopPlan } from "@/lib/marketCheckout";
import { readAccount } from "@/lib/marketBank";
import { paidWhen, type PayAccount } from "@/lib/marketPayRules";
import { SHOWN_BRAND, brandShopName } from "@/lib/brandShops";
import { shopOrders } from "@/lib/marketOrders";
import { isShopkeeper, ordersSession, ownOrders } from "@/lib/myShop";
import { canManageIntegrations } from "@/lib/rbac";
import { LAW_FIRST, PAY_WAYS, POLICY_LENGTH, SHOP_POLICIES, type ShopPolicies } from "@/lib/shopPolicies";
import { formatDate, formatMoney } from "@/lib/utils";

import { saveBankAccount, savePolicies, saveReturnRules } from "./actions";

export const metadata = { title: "Marketplace orders" };

const SHOWN = 300;

type Order = Awaited<ReturnType<typeof shopOrders>>[number];

export default async function MarketOrdersPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const session = await ordersSession();
  if (!session) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const keeper = isShopkeeper(session);
  const asked = keeper ? undefined : (await searchParams).brand;
  // Only one of the business's shops: a brand's, or its own.
  const one = asked && asked !== "none" ? await db.brand.findFirst({ where: { id: asked }, select: { id: true, name: true, marketName: true } }) : null;
  const only = asked === "none" ? null : (ownOrders(session) ?? one?.id);
  const [orders, reviews, ratings, rules, brandShops] = await Promise.all([
    shopOrders(session.businessId, SHOWN, only),
    ownReviews(session.businessId, ownOrders(session)),
    shopRatings([session.businessId]),
    db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { id: true, plan: true, ...SHOP_POLICIES, marketPayoutEnc: true, marketPayoutOkAt: true } }),
    db.brand.count({ where: SHOWN_BRAND }),
  ]);
  const terms = await termsFor(rules);
  const showAccount = !keeper && (terms ? !terms.own : !!rules.marketPayoutEnc);
  const plan = showAccount ? (await payPlans([session.businessId])).get(session.businessId)! : null;
  const rating = ratings.get(session.businessId);
  const now = new Date();
  const act = orders.filter((o) => !isOver(o, now) && stateWords(o, "SELLER", now).tone === "act");
  const wait = orders.filter((o) => !isOver(o, now) && stateWords(o, "SELLER", now).tone !== "act");
  const over = orders.filter((o) => isOver(o, now));
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="page-title">Marketplace orders</h1>
        <p className="mt-1 text-sm text-stone-600">Orders and offers from buyers on the marketplace{!keeper && only !== undefined && <>, only {one ? brandShopName(one) : "your main shop"}</>}.</p>
        {!keeper && only !== undefined && <Link href="/market-orders" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">Show all my shops</Link>}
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
          <p className="mb-3 text-sm text-stone-600">{keeper ? "About orders of your shop." : rating ? ratingWords(rating) : "Buyers see no reviews at the moment."}</p>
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

      {plan && <Account account={readAccount(rules.marketPayoutEnc)} checked={!!rules.marketPayoutOkAt} plan={plan} returnDays={rules.returnDays} mayChange={canManageIntegrations(session.roles)} />}

      {keeper ? (
        <p className="card text-sm leading-relaxed text-stone-700">
          {rules.returnDays === null ? "" : `Buyers read about sending a piece back: “${returnWords(rules)}” `}
          How buyers pay, returns and terms are the same in every shop of {session.businessName}. Ask them if something should change.
        </p>
      ) : (
        <>
          <Returns rules={{ returnDays: rules.returnDays, returnShopPays: rules.returnShopPays, returnNote: rules.returnNote }} />
          <Policies own={rules} asksWays={!terms} brandShops={brandShops > 0} />
        </>
      )}
    </div>
  );
}

/** Where the marketplace sends this shop's money, and how soon. */
function Account({ account, checked, plan, returnDays, mayChange }: { account: PayAccount | null; checked: boolean; plan: ShopPlan; returnDays: number | null; mayChange: boolean }) {
  const missing = [!plan.checked && "our team has checked who you are", plan.sales < plan.need && `you have finished ${plan.need} sales to different buyers (you have ${plan.sales})`].filter(Boolean).join(", and ");
  const box = (name: keyof PayAccount, label: string, most: number, help?: string) => (
    <div>
      <label className="label" htmlFor={`account-${name}`}>
        {label}
      </label>
      <input id={`account-${name}`} name={name} required={name !== "swift"} maxLength={most} autoComplete="off" spellCheck={false} defaultValue={String(account?.[name] ?? "")} className="input min-h-[44px]" aria-describedby={help ? `${name}-help ${name}-problem` : `${name}-problem`} />
      {help && (
        <p id={`${name}-help`} className="mt-1 text-sm text-stone-600">
          {help}
        </p>
      )}
      <FieldError name={name} />
    </div>
  );
  return (
    <section id="account" className="card scroll-mt-4" aria-labelledby="account-title">
      <h2 id="account-title" className="section-title">
        Your bank account
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-stone-700">
        Buyers pay on GemLog Marketplace, and we send your part to this account {paidWhen(plan, returnDays, "you")}.
      </p>
      {!plan.trusted && <p className="mt-2 text-sm leading-relaxed text-stone-700">{missing ? `You are new here. You are paid sooner, soon after you send the piece, once ${missing}.` : "You are paid sooner again once the open complaint of a buyer is settled."}</p>}
      {account && (
        <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm leading-relaxed">
          <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{account.holder}</p>
          <p className="text-stone-700 [overflow-wrap:anywhere]">
            {account.bank}, {account.branch}, account ending {account.number.slice(-4)}
          </p>
          <p className={`mt-1 font-medium ${checked ? "text-green-700" : "text-amber-800"}`}>{checked ? "Our team has checked it." : "Our team still has to check it. Until then no money is sent."}</p>
        </div>
      )}
      {mayChange ? (
        <details open={!account} className="mt-3">
          <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-ink-900">{account ? "Change it" : "Write it down"}</summary>
          <FieldForm action={saveBankAccount} submit="Save this account" pending="Saving…" className="public-form mt-2 space-y-4" buttonClassName="btn-primary min-h-[44px]" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {box("holder", "Name on the account", 100, "Exactly as the bank writes it. It should be you or your company.")}
            <div className="grid gap-4 sm:grid-cols-2">
              {box("bank", "Bank", 100)}
              {box("branch", "Branch", 100)}
            </div>
            {box("number", "Account number", 40)}
            <fieldset>
              <legend className="label">Where the bank is</legend>
              <div className="flex flex-wrap gap-x-6">
                {[["no", "In Sri Lanka"], ["yes", "In another country"]].map(([value, label]) => (
                  <label key={value} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-ink-900">
                    <input type="radio" name="abroad" value={value} defaultChecked={(account?.abroad ? "yes" : "no") === value} className="h-5 w-5" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {box("swift", "SWIFT code, only for a bank in another country", 20)}
            <p className="text-sm leading-relaxed text-stone-600">Buyers never see this. After every change our team checks the account again before money is sent. Never write a password or a card number here.</p>
          </FieldForm>
        </details>
      ) : (
        <p className="mt-3 text-sm text-stone-600">Only the Owner of this shop can change it.</p>
      )}
    </section>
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

/** Everything else a shop tells buyers before they order, in its own words. */
function Policies({ own, asksWays, brandShops }: { own: ShopPolicies; /** Not while buyers pay at the marketplace's checkout, which is the same for every shop. */ asksWays: boolean; brandShops: boolean }) {
  const written = { payWays: own.payWays, deliveryPolicy: own.deliveryPolicy, shopTerms: own.shopTerms };
  const text = (name: "deliveryPolicy" | "shopTerms", label: string, help: string, example: string) => (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <textarea id={name} name={name} rows={5} maxLength={POLICY_LENGTH} defaultValue={own[name] ?? ""} className="input" placeholder={example} aria-describedby={`${name}-help`} />
      <p id={`${name}-help`} className="mt-1 text-sm text-stone-600">
        {help}
      </p>
    </div>
  );
  return (
    <section id="policies" className="card scroll-mt-4" aria-labelledby="policies-title">
      <h2 id="policies-title" className="section-title">
        Your shop&apos;s policies
      </h2>
      <p className="mb-4 mt-2 text-sm leading-relaxed text-stone-700">Buyers read this on your shop&apos;s page, on every piece and before they order.{brandShops && " It counts for all your shops."}</p>
      <FieldForm key={JSON.stringify(written)} action={savePolicies} submit="Save" pending="Saving…" className="public-form space-y-5" buttonClassName="btn-primary min-h-[44px]" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {asksWays ? (
          <fieldset aria-describedby="payWay-help payWay-problem">
            <legend className="label">How buyers can pay you</legend>
            <input type="hidden" name="asksWays" value="1" />
            <div className="grid gap-x-6 sm:grid-cols-2">
              {PAY_WAYS.map((w) => (
                <label key={w.key} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
                  <input type="checkbox" name="payWay" value={w.key} defaultChecked={own.payWays.includes(w.key)} className="h-5 w-5 shrink-0 rounded border-stone-300" />
                  {w.label}
                </label>
              ))}
            </div>
            <p id="payWay-help" className="mt-1 text-sm text-stone-600">
              Never write an account number on this page. You give it to one buyer at a time, when you say yes to the order.
            </p>
            <FieldError name="payWay" />
          </fieldset>
        ) : (
          <p className="text-sm leading-relaxed text-stone-700">Buyers pay on GemLog Marketplace, so you don&apos;t have to say how.</p>
        )}
        {text("deliveryPolicy", "How you send", "How long it takes, who carries it, whether it is insured, and who pays customs.", "For example: sent within 3 working days by insured courier. Sri Lanka 2 to 4 days, other countries 5 to 10. Customs duty is paid by the buyer.")}
        {text("shopTerms", "Your own terms and conditions", "Leave it empty if you have none. Sending a piece back has its own answers, just above.", "For example: pieces made to order take 2 weeks and need half of the price first.")}
        <p className="text-sm leading-relaxed text-stone-600">Orders you have already keep the words they were made with. Buyers also read this: “{LAW_FIRST}”</p>
      </FieldForm>
    </section>
  );
}

function List({ orders, now, plain = false }: { orders: Order[]; now: Date; plain?: boolean }) {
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
                Order {o.number}, {o.buyerName}, {o.buyerCountry}, {formatDate(o.createdAt)}{o.brand && `, ${brandShopName(o.brand)}`}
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
