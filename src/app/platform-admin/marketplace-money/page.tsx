import type { ReactNode } from "react";
import { WhatsappLogo } from "@/components/icons";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { asCurrency } from "@/lib/currency";
import { CHECK_MINUTES, checkout, moneyOrders, payoutInfo, unsettledMoney } from "@/lib/marketCheckout";
import { DAYS_AFTER_ARRIVAL, DAYS_AFTER_SENDING, payoutFrom, percent, shares } from "@/lib/marketPayRules";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDate, formatMoney } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { checkNow, saveRates, saveStore, shopIsNotPaid, shopIsPaid, turnCheckout, wrongIsSettled } from "./actions";

export const metadata = { title: "Marketplace money" };

type Order = Awaited<ReturnType<typeof moneyOrders>>[number];
const LINK = "font-medium text-brand-700 underline underline-offset-4 hover:no-underline";
const HELP = "mt-1 text-sm text-stone-600";

const Card = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="card scroll-mt-4" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`} className="section-title">
      {title}
    </h2>
    {children}
  </section>
);

const Row = ({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) => (
  <div className="flex flex-wrap justify-between gap-x-4 border-t border-stone-100 py-2">
    <dt className="text-stone-600">{label}</dt>
    <dd className={`ml-auto text-right tabular-nums ${strong ? "font-semibold text-ink-900" : ""}`}>{value}</dd>
  </div>
);

export default async function MarketplaceMoneyPage() {
  if (!(await isPlatformSuperadmin(await requireSessionOrRedirect()))) return <NoAccess />;
  const [c, money, done] = await Promise.all([checkout(), unsettledMoney(), moneyOrders({ OR: [{ shopPaidAt: { not: null } }, { refundedAt: { not: null } }] }, 1000)]);
  const connected = !!c?.connectedAt;
  const on = connected && !!c?.on;
  const rates = { commission: c?.commission ?? 3, commissionPaying: c?.commissionPaying ?? 3, cardRate: c?.cardRate ?? 5.5 };
  const store = c?.storeDomain?.replace(".myshopify.com", "");
  const example = (commission: number) => formatMoney(shares(1000, { amount: 1000, deliveryCost: 0 }, { commission, cardRate: rates.cardRate }, "USD").shopShare, "USD");

  return (
    <PlatformFrame title="Platform Admin: marketplace money">
      <div>
        <h1 className="page-title">Marketplace money</h1>
        <p className="text-sm leading-relaxed text-stone-600">Buyers pay in your Shopify store. You keep your commission and pay each shop its share by bank. This page counts it for you; it never sends money itself.</p>
      </div>

      <section className={`rounded-2xl border p-5 ${on ? "border-green-200 bg-green-50" : "border-stone-200 bg-white"}`} aria-labelledby="switch-title">
        <h2 id="switch-title" className="font-semibold text-ink-900">
          {on ? "Buyers pay through your Shopify store" : "Switched off: buyers pay the shops themselves"}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-stone-700">
          {on
            ? `On since ${formatDate(c!.turnedOnAt!)}. It counts for every order a shop says yes to from then on. We ask Shopify every ${CHECK_MINUTES} minutes who has paid.`
            : connected
              ? "Everything is ready. Shops pay no commission until you switch this on."
              : "Nothing has changed for shops or buyers. First connect your Shopify store below."}
        </p>
        {c?.problem && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {c.problem}
          </p>
        )}
        {connected && (
          <div className="mt-4 space-y-4">
            {on ? (
              <>
                <SupportForm action={checkNow} submit="Look for payments now" pending="Asking Shopify…" done="Done." secondary>
                  {null}
                </SupportForm>
                <details>
                  <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-ink-900">Switch it off</summary>
                  <p className="mb-3 text-sm leading-relaxed text-stone-700">New orders are then paid straight to the shops again. Orders that were agreed before are still paid here.</p>
                  <SupportForm action={turnCheckout.bind(null, false)} submit="Switch off" pending="Saving…" secondary>
                    {null}
                  </SupportForm>
                </details>
              </>
            ) : (
              <SupportForm action={turnCheckout.bind(null, true)} submit="Switch it on" pending="Saving…">
                <label className="flex items-start gap-3 text-sm leading-relaxed text-ink-900">
                  <input type="checkbox" name="agreed" className="mt-0.5 h-5 w-5 shrink-0" />
                  Onepay has agreed in writing that other sellers&apos; sales may be paid through my account, and a lawyer or accountant has told me what the law and tax ask of me.
                </label>
              </SupportForm>
            )}
          </div>
        )}
      </section>

      {money.problems.length > 0 && (
        <Card id="look" title="Look at these">
          <ul className="mt-2 divide-y divide-stone-100">
            {money.problems.map((o) => (
              <li key={o.id} className="py-3 text-sm leading-relaxed">
                <p className="font-medium text-ink-900">Order {o.number}, {o.business.name}</p>
                <p className="text-stone-700">{o.payProblem}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {money.refund.length > 0 && (
        <Card id="refund" title="Give the buyer the money back">
          <p className={HELP}>These were paid and then cancelled. Open the order in Shopify and press Refund. It leaves this list by itself.</p>
          <ul className="mt-2 divide-y divide-stone-100">
            {money.refund.map((o) => (
              <li key={o.id} className="py-3 text-sm">
                <p className="font-medium text-ink-900">
                  {o.payOrderName} in Shopify, {paid(o)}
                </p>
                <p className="text-stone-600 [overflow-wrap:anywhere]">Order {o.number}: {o.itemName}, {o.business.name}</p>
              </li>
            ))}
          </ul>
          {store && (
            <a href={`https://admin.shopify.com/store/${store}/orders`} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex min-h-[44px] items-center text-sm`}>
              Open my orders in Shopify
            </a>
          )}
        </Card>
      )}

      {money.held.length > 0 && (
        <Card id="held" title="A buyer says something is wrong">
          <p className={HELP}>Don&apos;t pay these shops yet. Talk to both sides, then decide. To give the money back, open the order in Shopify and press Refund; it then leaves this list by itself.</p>
          <ul className="mt-2 divide-y divide-stone-100">
            {money.held.map((o) => (
              <li key={o.id} className="space-y-3 py-4 text-sm">
                <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">Order {o.number}, {o.business.name}: {o.itemName}, {paid(o)} ({o.payOrderName})</p>
                <p className="whitespace-pre-line border-l-4 border-amber-300 pl-4 leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{o.problemText}</p>
                <div className="flex flex-wrap gap-x-6">
                  <Chat to={o.buyerPhone}>WhatsApp the buyer</Chat>
                  {o.business.whatsappContactNumber && <Chat to={o.business.whatsappContactNumber}>WhatsApp the shop</Chat>}
                </div>
                <SupportForm action={wrongIsSettled.bind(null, o.id)} submit="It is settled, the shop can be paid" pending="Saving…" secondary>
                  {null}
                </SupportForm>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card id="pay" title="Pay these shops now">
        {money.due.length === 0 ? <p className={HELP}>Nobody at the moment. A shop comes here {DAYS_AFTER_ARRIVAL} days after the buyer says the piece has arrived, or when the days for sending it back are over. If the buyer says nothing, {DAYS_AFTER_SENDING} days after it was sent.</p> : <ul className="mt-2 divide-y divide-stone-100">{money.due.map((o) => <Pay key={o.id} o={o} />)}</ul>}
      </Card>

      {money.waiting.length > 0 && (
        <Card id="waiting" title="Paid by the buyer, not yet time to pay the shop">
          <ul className="mt-2 divide-y divide-stone-100">
            {money.waiting.map((o) => {
              const from = payoutFrom(o);
              return (
                <li key={o.id} className="py-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-x-4">
                    <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.business.name}, order {o.number}</p>
                    <p className="ml-auto tabular-nums">{share(o)}</p>
                  </div>
                  <p className="text-stone-600">{from ? `${o.receivedAt ? "It has arrived." : "It is on its way."} Pay from ${formatDate(from)}.` : "The shop hasn't sent the piece yet."}</p>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {done.length > 0 && <Done orders={done} />}

      <Card id="rates" title="What selling costs">
        <SupportForm action={saveRates} submit="Save" pending="Saving…" done="Saved. It counts for the next order a shop says yes to." secondary>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Percent name="commission" label="Your commission, free shops" value={rates.commission} />
            <Percent name="commissionPaying" label="Your commission, shops that pay for GemLog OS" value={rates.commissionPaying} />
            <Percent name="cardRate" label="Card payment and Shopify" value={rates.cardRate} />
          </div>
          <p className="text-sm leading-relaxed text-stone-700">
            Of a US$1,000 gem a free shop gets {example(rates.commission)}, and a shop that pays for GemLog OS {example(rates.commissionPaying)}. The commission is taken from the price only, the card part from everything the buyer pays. Your own shop pays nothing.
          </p>
          <p className="text-sm leading-relaxed text-stone-700">Set the card part to what Onepay and Shopify really take from you: look at your Onepay statement and your Shopify bill.</p>
        </SupportForm>
      </Card>

      <Card id="store" title={connected ? `Connected to ${c?.storeName || c?.storeDomain}` : "Connect your Shopify store"}>
        {connected && <p className={HELP}>{c?.storeDomain}, prices in {c?.currency}. The secret is stored encrypted and never shown.</p>}
        <details open={!connected} className="mt-2">
          <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-ink-900">{connected ? "Change the connection" : "How to do it"}</summary>
          <ol className="mb-5 mt-1 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-stone-700">
            <li>
              Open{" "}
              <a href="https://dev.shopify.com/dashboard" target="_blank" rel="noopener noreferrer" className={LINK}>
                Shopify&apos;s Dev Dashboard
              </a>{" "}
              with the account that owns the store, and create an app. Call it GemLog Marketplace.
            </li>
            <li>Under access scopes choose write_draft_orders and read_orders. If Shopify asks about customer data, say it is for orders. Release the version.</li>
            <li>Install the app in your store.</li>
            <li>Open the app&apos;s settings and copy the Client ID and the secret into the boxes here. Don&apos;t send them to anybody, also not in a chat.</li>
          </ol>
          <SupportForm action={saveStore} submit={connected ? "Check and save" : "Connect"} pending="Asking Shopify…" done="Connected.">
            <div>
              <label className="label" htmlFor="store-address">
                Your store&apos;s Shopify address
              </label>
              <input id="store-address" name="store" required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="your-store.myshopify.com" defaultValue={c?.storeDomain ?? ""} className="input min-h-[44px]" />
              <p className={HELP}>In Shopify under Settings, Domains. It ends in .myshopify.com.</p>
            </div>
            <div>
              <label className="label" htmlFor="client-id">
                Client ID
              </label>
              <input id="client-id" name="clientId" required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} defaultValue={c?.clientId ?? ""} className="input min-h-[44px]" />
            </div>
            <div>
              <label className="label" htmlFor="client-secret">
                Secret
              </label>
              <input id="client-secret" name="clientSecret" type="password" required={!connected} maxLength={300} autoComplete="off" className="input min-h-[44px]" />
              {connected && <p className={HELP}>Leave it empty to keep the one we have.</p>}
            </div>
          </SupportForm>
        </details>
      </Card>
    </PlatformFrame>
  );
}

const inStore = (o: Order, amount: number | null) => formatMoney(amount ?? 0, asCurrency(o.payCurrency));
const paid = (o: Order) => inStore(o, o.payAmount);
const share = (o: Order) => inStore(o, o.shopShare);

const Chat = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={`https://wa.me/${to.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex min-h-[44px] items-center gap-2`}>
    <WhatsappLogo size={18} aria-hidden="true" />
    {children}
  </a>
);

function Percent({ name, label, value }: { name: string; label: string; value: number }) {
  return (
    <div className="flex flex-col justify-end">
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <span className="flex items-center gap-2">
        <input id={name} name={name} inputMode="decimal" required maxLength={6} autoComplete="off" defaultValue={value} className="input min-h-[44px] max-w-[6rem]" />
        <span aria-hidden="true">%</span>
      </span>
    </div>
  );
}

function Pay({ o }: { o: Order }) {
  const where = payoutInfo(o.business.marketPayoutEnc);
  return (
    <li className="space-y-3 py-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.business.name}, order {o.number}</h3>
        <p className="ml-auto text-lg font-semibold tabular-nums text-ink-900">{share(o)}</p>
      </div>
      <p className="text-stone-700 [overflow-wrap:anywhere]">
        {o.itemName}. {o.receivedAt ? `The buyer says it arrived on ${formatDate(o.receivedAt)}.` : `Sent on ${formatDate(o.sentAt!)}${o.sentHow ? ` (${o.sentHow})` : ""}. The buyer hasn't said that it arrived: look the parcel up first.`}
      </p>
      <dl>
        <Row label={`The buyer paid (${o.payOrderName})`} value={paid(o)} />
        <Row label={`Your commission, ${percent(o.commissionRate ?? 0)}`} value={`− ${inStore(o, o.commission)}`} />
        <Row label={`Card payment, ${percent(o.cardRate ?? 0)}`} value={`− ${inStore(o, o.cardCost)}`} />
        <Row label="For the shop" value={share(o)} strong />
      </dl>
      <div className="rounded-lg bg-stone-50 px-4 py-3">
        <p className="font-medium text-ink-900">Send it to</p>
        <p className="mt-1 whitespace-pre-line text-stone-700 [overflow-wrap:anywhere]">{where ?? "The shop hasn't written where."}</p>
      </div>
      {o.business.whatsappContactNumber && (
        <Chat to={o.business.whatsappContactNumber}>Ask the shop</Chat>
      )}
      <SupportForm action={shopIsPaid.bind(null, o.id)} submit="I have paid the shop" pending="Saving…">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor={`amount-${o.id}`}>
              Amount you sent, in {o.payCurrency}
            </label>
            <input id={`amount-${o.id}`} name="amount" inputMode="decimal" required maxLength={20} autoComplete="off" defaultValue={o.shopShare ?? undefined} className="input min-h-[44px]" />
          </div>
          <div>
            <label className="label" htmlFor={`how-${o.id}`}>
              Bank and reference number
            </label>
            <input id={`how-${o.id}`} name="how" required maxLength={200} autoComplete="off" className="input min-h-[44px]" />
          </div>
        </div>
      </SupportForm>
    </li>
  );
}

function Done({ orders }: { orders: Order[] }) {
  const sum = new Map<string, number>();
  for (const o of orders) if (o.shopPaidAt && o.payCurrency) sum.set(o.payCurrency, (sum.get(o.payCurrency) ?? 0) + (o.commission ?? 0));
  return (
    <Card id="done" title="Finished">
      <p className={HELP}>Your commission so far: {[...sum].map(([code, n]) => formatMoney(n, asCurrency(code))).join(" and ") || "none yet"}.</p>
      <ul className="mt-2 divide-y divide-stone-100">
        {[...orders].reverse().slice(0, 50).map((o) => (
          <li key={o.id} className="py-3 text-sm">
            <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.business.name}, order {o.number}</p>
            {o.shopPaidAt ? (
              <details>
                <summary className="min-h-[44px] cursor-pointer py-2.5 text-stone-700 [overflow-wrap:anywhere]">
                  {inStore(o, o.shopPaidAmount)} sent on {formatDate(o.shopPaidAt)}: {o.shopPaidHow}
                </summary>
                <SupportForm action={shopIsNotPaid.bind(null, o.id)} submit="That was a mistake, I haven't paid it" pending="Saving…" secondary>
                  {null}
                </SupportForm>
              </details>
            ) : (
              <p className="text-stone-700">The buyer got the money back on {formatDate(o.refundedAt!)}.</p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
