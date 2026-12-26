import type { ReactNode } from "react";
import { WhatsappLogo } from "@/components/icons";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { asCurrency } from "@/lib/currency";
import { emailFrom } from "@/lib/email";
import { accountsToCheck, goesByItself, mailTrouble, readAccount, whyNotBank } from "@/lib/marketBank";
import { CHECK_MINUTES, checkout, moneyOrders, unsettledMoney, type MoneyOrder as Order } from "@/lib/marketCheckout";
import { DAYS_AFTER_SENDING, payReference, payoutFrom, percent, shares, type PayAccount } from "@/lib/marketPayRules";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { CHECKOUT_WAYS, PAY_WAYS } from "@/lib/shopPolicies";
import { formatDate, formatMoney } from "@/lib/utils";
import type { MarketCheckout } from "@prisma/client";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { accountIsTheirs, askTheBank, bankDidNotPay, checkNow, savePaying, saveRates, saveStore, saveWays, shopIsNotPaid, shopIsPaid, turnCheckout, wrongIsSettled } from "./actions";

export const metadata = { title: "Marketplace money" };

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
    <dd className={`ml-auto text-right ${strong ? "font-semibold text-ink-900" : ""}`}>{value}</dd>
  </div>
);

export default async function MarketplaceMoneyPage() {
  if (!(await isPlatformSuperadmin(await requireSessionOrRedirect()))) return <NoAccess />;
  const [c, money, accounts, done] = await Promise.all([checkout(), unsettledMoney(), accountsToCheck(), moneyOrders({ OR: [{ shopPaidAt: { not: null } }, { refundedAt: { not: null } }] }, 1000)]);
  const connected = !!c?.connectedAt;
  const on = connected && !!c?.on;
  const rates = { commission: c?.commission ?? 3, commissionPaying: c?.commissionPaying ?? 3, cardRate: c?.cardRate ?? 5.5 };
  const store = c?.storeDomain?.replace(".myshopify.com", "");
  const example = (commission: number) => formatMoney(shares(1000, { amount: 1000, deliveryCost: 0 }, { commission, cardRate: rates.cardRate }, "USD").shopShare, "USD");

  return (
    <PlatformFrame title="Platform Admin: marketplace money">
      <div>
        <h1 className="page-title">Marketplace money</h1>
        <p className="text-sm leading-relaxed text-stone-600">Buyers pay in your Shopify store. You keep your commission and pay each shop its share by bank. This page counts it for you and can ask your bank by e-mail. The money itself moves only when your bank or you send it.</p>
      </div>

      <section className={`rounded-2xl border p-5 ${on ? "border-green-200 bg-green-50" : "border-stone-200 bg-white"}`} aria-labelledby="switch-title">
        <h2 id="switch-title" className="font-semibold text-ink-900">
          {on ? "Buyers pay through your Shopify store" : "Switched off: buyers pay the shops themselves"}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-stone-700">
          {on
            ? `On since ${formatDate(c!.turnedOnAt!)}. It counts for every order a shop says yes to from then on. We ask Shopify every ${CHECK_MINUTES} minutes who has paid.${c?.bankAuto ? " The button looks now, and e-mails the bank for the shops whose day has come." : ""}`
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
          <p className={HELP}>Talk to both sides, then decide. To give the money back, open the order in Shopify and press Refund; it then leaves this list by itself.</p>
          <ul className="mt-2 divide-y divide-stone-100">
            {money.held.map((o) => (
              <li key={o.id} className="space-y-3 py-4 text-sm">
                <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">Order {o.number}, {o.business.name}: {o.itemName}, {paid(o)} ({o.payOrderName})</p>
                {(o.shopPaidAt || o.bankAskedAt) && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{o.shopPaidAt ? `The shop got its ${inStore(o, o.shopPaidAmount)} on ${formatDate(o.shopPaidAt)} already.` : `The bank was asked on ${formatDate(o.bankAskedAt!)} to pay the shop. Call the bank now if it must stop (${payReference(o)}).`}</p>}
                <p className="whitespace-pre-line border-l-4 border-amber-300 pl-4 leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{o.problemText}</p>
                <div className="flex flex-wrap gap-x-6">
                  <Chat to={o.buyerPhone}>WhatsApp the buyer</Chat>
                  {o.business.whatsappContactNumber && <Chat to={o.business.whatsappContactNumber}>WhatsApp the shop</Chat>}
                </div>
                <SupportForm action={wrongIsSettled.bind(null, o.id)} submit={o.shopPaidAt ? "It is settled" : "It is settled, the shop can be paid"} pending="Saving…" secondary>
                  {null}
                </SupportForm>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {accounts.length > 0 && (
        <Card id="accounts" title="Check these bank accounts">
          <p className={HELP}>New, or just changed. Call the shop on a number you already know, not one from an e-mail or a message, and have it read the account to you. Nothing is paid to an account before you press the button.</p>
          <ul className="mt-2 divide-y divide-stone-100">
            {accounts.map((b) => {
              const account = readAccount(b.marketPayoutEnc);
              return (
                <li key={b.id} className="space-y-3 py-4 text-sm">
                  <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{b.name}</p>
                  {account ? <Where account={account} /> : <p className="text-stone-700">It can&apos;t be read any more. Ask the shop to write it down again.</p>}
                  {account && b.marketPayoutAt && (
                    <SupportForm action={accountIsTheirs.bind(null, b.id, b.marketPayoutAt.getTime())} submit="I have checked it, it is theirs" pending="Saving…" secondary>
                      {null}
                    </SupportForm>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card id="pay" title="Pay these shops now">
        {money.due.length === 0 ? <p className={HELP}>Nobody at the moment. A shop you know comes here {c?.payDays ?? 3} working days after it sent the piece; a new one, that many after the buyer says it has arrived.</p> : <ul className="mt-2 divide-y divide-stone-100">{money.due.map((o) => <Pay key={o.id} o={o} c={c} />)}</ul>}
      </Card>

      {money.asked.length > 0 && (
        <Card id="asked" title="The bank has been asked">
          <p className={HELP}>When you see the payment leave your account, say so here. The shop then reads that it is paid.</p>
          <ul className="mt-2 divide-y divide-stone-100">
            {money.asked.map((o) => (
              <li key={o.id} className="space-y-3 py-4 text-sm">
                <div className="flex flex-wrap justify-between gap-x-4">
                  <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.business.name}, order {o.number}</p>
                  <p className="ml-auto font-semibold text-ink-900">{share(o)}</p>
                </div>
                <p className="text-stone-700 [overflow-wrap:anywhere]">Asked on {formatDate(o.bankAskedAt!)} to pay {o.bankAskedTo}. Reference {payReference(o)}.</p>
                <PaidForm o={o} submit="It has left my account" how={`Bank transfer ${payReference(o)}`} />
                <details>
                  <summary className="min-h-[44px] cursor-pointer py-2.5 text-stone-700">The bank didn&apos;t pay it</summary>
                  <p className="mb-3 leading-relaxed text-stone-700">Ask the bank first, so that it isn&apos;t paid twice. The order then goes back to the ones to pay.</p>
                  <SupportForm action={bankDidNotPay.bind(null, o.id)} submit="It wasn't paid" pending="Saving…" secondary>
                    {null}
                  </SupportForm>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {money.waiting.length > 0 && (
        <Card id="waiting" title="Paid by the buyer, not yet time to pay the shop">
          <ul className="mt-2 divide-y divide-stone-100">
            {money.waiting.map((o) => {
              const from = payoutFrom(o, o.plan);
              return (
                <li key={o.id} className="py-3 text-sm">
                  <div className="flex flex-wrap justify-between gap-x-4">
                    <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.business.name}, order {o.number}</p>
                    <p className="ml-auto">{share(o)}</p>
                  </div>
                  <p className="text-stone-600">{from ? `${o.receivedAt ? "It has arrived." : "It is on its way."} ${o.plan.trusted ? "" : "New shop, or one with an open complaint. "}Pay from ${formatDate(from)}${o.plan.trusted || o.receivedAt ? "" : ", or sooner once the buyer says that it has arrived"}.` : "The shop hasn't sent the piece yet."}</p>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {done.length > 0 && <Done orders={done} />}

      <Paying c={c} />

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

      <Card id="ways" title="Ways to pay">
        <p className={HELP}>What people read on the pages. It doesn&apos;t switch anything on: do that in Shopify under Settings, Payments.</p>
        <SupportForm action={saveWays} submit="Save" pending="Saving…" done="Saved." secondary>
          <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <Ways name="payWay" title="Buyers, at your Shopify checkout" ways={CHECKOUT_WAYS} chosen={c?.payWays ?? []} help={on ? "Every marketplace buyer reads it." : "Shown to buyers when the checkout is switched on. Until then each shop says itself how it is paid."} />
            <Ways name="planPayWay" title="Shops, for a GemLog OS plan" ways={PAY_WAYS} chosen={c?.planPayWays ?? []} help="Shown where a shop orders a plan. You still write to it about paying." />
          </div>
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

const Where = ({ account }: { account: PayAccount }) => (
  <dl className="rounded-lg bg-stone-50 px-4 py-2">
    <Row label="Name on the account" value={account.holder} />
    <Row label="Bank" value={`${account.bank}, ${account.branch}`} />
    <Row label="Account number" value={account.number} strong />
    {account.abroad && <Row label="In another country, SWIFT" value={account.swift} />}
  </dl>
);

function PaidForm({ o, submit, how }: { o: Order; submit: string; how?: string }) {
  return (
    <SupportForm action={shopIsPaid.bind(null, o.id)} submit={submit} pending="Saving…" secondary={!how}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`amount-${o.id}`}>
            Amount sent, in {o.payCurrency}
          </label>
          <input id={`amount-${o.id}`} name="amount" inputMode="decimal" required maxLength={20} autoComplete="off" defaultValue={o.shopShare ?? undefined} className="input min-h-[44px]" />
        </div>
        <div>
          <label className="label" htmlFor={`how-${o.id}`}>
            Bank and reference number
          </label>
          <input id={`how-${o.id}`} name="how" required maxLength={200} autoComplete="off" defaultValue={how} className="input min-h-[44px]" />
        </div>
      </div>
    </SupportForm>
  );
}

function Pay({ o, c }: { o: Order; c: MarketCheckout | null }) {
  const account = readAccount(o.business.marketPayoutEnc);
  const reason = whyNotBank(o, c);
  return (
    <li className="space-y-3 py-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.business.name}, order {o.number}</h3>
        <p className="ml-auto text-lg font-semibold text-ink-900">{share(o)}</p>
      </div>
      <p className="text-stone-700 [overflow-wrap:anywhere]">
        {o.itemName}. Sent on {formatDate(o.sentAt!)}{o.sentHow ? ` (${o.sentHow})` : ""}. {o.receivedAt ? `The buyer says it arrived on ${formatDate(o.receivedAt)}.` : "The buyer hasn't said that it arrived: look the parcel up first."}
      </p>
      <dl>
        <Row label={`The buyer paid (${o.payOrderName})`} value={paid(o)} />
        <Row label={`Your commission, ${percent(o.commissionRate ?? 0)}`} value={`− ${inStore(o, o.commission)}`} />
        <Row label={`Card payment, ${percent(o.cardRate ?? 0)}`} value={`− ${inStore(o, o.cardCost)}`} />
        <Row label="For the shop" value={share(o)} strong />
      </dl>
      {account && <Where account={account} />}
      {o.business.whatsappContactNumber && <Chat to={o.business.whatsappContactNumber}>Ask the shop</Chat>}
      {o.bankProblem && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">
          {o.bankProblem}
        </p>
      )}
      {reason ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 leading-relaxed text-amber-900">{reason}</p>
      ) : (
        <>
          {goesByItself(o, c) && <p className="text-stone-700">The e-mail goes by itself in the bank&apos;s next working hours. You can also send it now.</p>}
          <SupportForm action={askTheBank.bind(null, o.id)} submit={`E-mail the bank to pay ${share(o)}`} pending="Sending…">
            {null}
          </SupportForm>
        </>
      )}
      <details open={!!reason && !!account && !!o.business.marketPayoutOkAt}>
        <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">I have paid it myself</summary>
        <PaidForm o={o} submit="I have paid the shop" />
      </details>
    </li>
  );
}

/** When shops are paid, and the bank that is asked to do it. */
function Ways({ name, title, ways, chosen, help }: { name: string; title: string; ways: readonly { key: string; label: string }[]; chosen: string[]; help: string }) {
  return (
    <fieldset aria-describedby={`${name}-help`}>
      <legend className="label">{title}</legend>
      {ways.map((w) => (
        <label key={w.key} className="flex min-h-[44px] items-center gap-3 text-sm text-ink-900">
          <input type="checkbox" name={name} value={w.key} defaultChecked={chosen.includes(w.key)} className="h-5 w-5 shrink-0" />
          {w.label}
        </label>
      ))}
      <p id={`${name}-help`} className={HELP}>
        {help}
      </p>
    </fieldset>
  );
}

function Paying({ c }: { c: MarketCheckout | null }) {
  const trouble = mailTrouble();
  const box = (name: string, label: string, value: string | number, help: string, more: { type?: string; inputMode?: "numeric" | "decimal" | "email"; narrow?: boolean; required?: boolean } = {}) => (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input id={name} name={name} type={more.type} inputMode={more.inputMode} required={more.required} maxLength={200} autoComplete="off" defaultValue={value} aria-describedby={`${name}-help`} className={`input min-h-[44px] ${more.narrow ? "max-w-[10rem]" : ""}`} />
      <p id={`${name}-help`} className={HELP}>
        {help}
      </p>
    </div>
  );
  return (
    <Card id="paying" title="How shops are paid">
      <SupportForm action={savePaying} submit="Save" pending="Saving…" done="Saved." secondary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {box("payDays", "Working days until the bank is asked", c?.payDays ?? 3, "For a shop you know they count from the day it sent the piece. The bank then needs a day or two more.", { inputMode: "numeric", narrow: true, required: true })}
          {box("newShopSales", "A shop is new until it has finished this many sales", c?.newShopSales ?? 3, `To different buyers, and until you have checked its owner under Shops. For a new shop the days count from the piece's arrival, and not before its days for sending back are over. If the buyer says nothing: ${DAYS_AFTER_SENDING} days after sending.`, { inputMode: "numeric", narrow: true, required: true })}
          {box("bankEmail", "Your bank's e-mail address for payment instructions", c?.bankEmail ?? "", "Ask your bank which address it is, and which paper you have to sign for it.", { type: "email" })}
          {box("bankCopyTo", "Your own e-mail address", c?.bankCopyTo ?? "", "You get a copy of every e-mail, and the bank's answers.", { type: "email" })}
          {box("bankFrom", "Your account it is paid from", c?.bankFrom ?? "", "As the bank knows it, for example the name and number. It is written in the e-mail.")}
          {box("bankAutoUpTo", `By itself only up to this amount${c?.currency ? `, in ${c.currency}` : ""}`, c?.bankAutoUpTo ?? 300000, "Anything above it waits for you on this page.", { inputMode: "decimal", narrow: true, required: true })}
        </div>
        {trouble ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm leading-relaxed text-amber-900">{trouble}</p>
        ) : (
          <p className="text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">The e-mails come from {emailFrom()}. Give your bank exactly this address.</p>
        )}
        <label className="flex items-start gap-3 text-sm leading-relaxed text-ink-900">
          <input type="checkbox" name="bankAuto" defaultChecked={c?.bankAuto ?? false} className="mt-0.5 h-5 w-5 shrink-0" />
          E-mail the bank by itself when a shop&apos;s day has come. My bank has agreed in writing to pay on these e-mails. New shops, shops with an open complaint and accounts abroad always wait for me.
        </label>
      </SupportForm>
    </Card>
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
            {o.shopPaidAt && o.refundedAt && <p className="font-medium text-red-700">The buyer got the money back on {formatDate(o.refundedAt)}, after the shop was paid. Ask the shop to return its part.</p>}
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
