import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { WhatsappLogo } from "@/components/icons";
import { OrderedLettering } from "@/components/market/OrderedLettering";
import { OrderNotes } from "@/components/market/OrderNotes";
import { asCurrency } from "@/lib/currency";
import { db } from "@/lib/db";
import { payPlans, termsFor, type ShopPlan } from "@/lib/marketCheckout";
import { readAccount } from "@/lib/marketBank";
import { DAYS_AFTER_SENDING, accountEnd, paidWhen, payStage, payoutFrom, percent, shares } from "@/lib/marketPayRules";
import { NOTE_LENGTH, isOver, mayWrite, sellerMay, shopSeesAddress, stateWords } from "@/lib/marketOrderRules";
import { REVIEW_LENGTH, STAR_WORDS, returnUntil, returnWords } from "@/lib/marketTrustRules";
import { shopOrder, writesInvoices, orderShopName } from "@/lib/marketOrders";
import { isShopkeeper, ordersSession, ownOrders } from "@/lib/myShop";
import { followsShopify } from "@/lib/shopifyShelf";
import { canRecordSale, canUseNameNecklaces } from "@/lib/rbac";
import { canOpen } from "@/lib/tools";
import { formatDate, formatMoney } from "@/lib/utils";
import { answerBuyerReview, answerOrder, writeToBuyer } from "../actions";

export const metadata = { title: "Marketplace order" };

const TONE = { act: "border-amber-300 bg-amber-50", wait: "border-stone-200 bg-stone-50", good: "border-green-200 bg-green-50", over: "border-stone-200 bg-white" };
const ERROR = "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700";
const MAIN = "btn-primary min-h-[48px] w-full px-6 text-base sm:w-auto";
const OTHER = "btn-secondary min-h-[44px]";

export default async function MarketOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await ordersSession();
  if (!session) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const { id } = await params;
  const [o, business] = await Promise.all([
    shopOrder(session.businessId, id, ownOrders(session)),
    db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { id: true, name: true, plan: true, marketPayInfo: true, marketPayoutEnc: true } }),
  ]);
  if (!o) notFound();
  const keeper = isShopkeeper(session);
  const shopName = orderShopName({ brand: o.brand, business });
  const [checkout, own] = [await termsFor(business), o.throughUs && !o.commissionRate && !o.cardRate];
  const plan = (await payPlans([session.businessId])).get(session.businessId)!;
  const account = readAccount(business.marketPayoutEnc);
  const yours = checkout && shares(o.amount, { amount: o.amount, deliveryCost: 0 }, checkout, asCurrency(o.currency));
  const shopify = o.itemId ? await followsShopify(session.businessId, o.itemId) : null;
  const currency = asCurrency(o.currency);
  const now = stateWords(o, "SELLER");
  const until = returnUntil(o);
  const seesAddress = shopSeesAddress(o);
  const price = formatMoney(o.amount, currency);
  const together = o.deliveryCost === null ? null : formatMoney(o.amount + o.deliveryCost, currency);
  const invoice = writesInvoices(session.tools) && canRecordSale(session.roles) && (o.status === "ACCEPTED" || o.status === "SENT" || o.status === "RECEIVED");
  const act = (move: Parameters<typeof answerOrder>[1]) => answerOrder.bind(null, o.id, move);

  /** The same two boxes for saying yes and for naming a price. */
  const terms = (of: string) => (
    <>
      <div>
        <label className="label" htmlFor={`${of}-delivery`}>
          What delivery to {o.buyerCountry} costs, in {o.currency}
        </label>
        <input id={`${of}-delivery`} name="deliveryCost" inputMode="decimal" required maxLength={16} autoComplete="off" defaultValue={o.deliveryCost ?? undefined} className="input max-w-[12rem]" aria-describedby={`${of}-delivery-help ${of}-delivery-problem`} />
        <p id={`${of}-delivery-help`} className="mt-1 text-sm text-stone-600">
          With insurance. Write 0 if it is free.
        </p>
        <FieldError name="deliveryCost" id={`${of}-delivery-problem`} />
      </div>
      {checkout && <input type="hidden" name="terms" value={`${checkout.commission} ${checkout.cardRate}`} />}
      {checkout?.own && <p className="text-sm leading-relaxed text-stone-700">The buyer pays in your own Shopify store. This is your own shop, so nothing is taken off here.</p>}
      {checkout && !checkout.own && !keeper && (
        <>
          <div className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm leading-relaxed text-stone-700">
            <p className="font-medium text-ink-900">The buyer pays GemLog Marketplace, and we pay you</p>
            <p className="mt-1">
              We keep {percent(checkout.commission)} of the price, and {percent(checkout.cardRate)} of everything the buyer pays goes to the card payment.
              {of === "yes" && yours && ` Of ${price} you get about ${formatMoney(yours.shopShare, currency)}, and what is left of the delivery money.`}
            </p>
            <p className="mt-1">You get it {paidWhen(plan, o.returnDays, "you")}.</p>
          </div>
          <p className="text-sm leading-relaxed text-stone-700">
            {account ? `We send it to ${accountEnd(account)}. ` : "You haven't told us your bank account yet. You can say yes now, but we can't send money before you do. "}
            <Link href="/market-orders#account" className="font-medium text-brand-700 underline underline-offset-4 hover:no-underline">
              {account ? "Look at it" : "Write it down"}
            </Link>
          </p>
        </>
      )}
      {!checkout && keeper && (
        <p className="text-sm leading-relaxed text-stone-700">
          {o.payInfo ?? business.marketPayInfo ? (
            <>
              The buyer pays {business.name}, and reads: <span className="whitespace-pre-line [overflow-wrap:anywhere]">“{o.payInfo ?? business.marketPayInfo}”</span>
            </>
          ) : (
            `${business.name} hasn't written how buyers pay yet. Ask them to answer one order first.`
          )}
        </p>
      )}
      {!checkout && !keeper && <div>
        <label className="label" htmlFor={`${of}-pay`}>
          How the buyer pays you
        </label>
        <textarea id={`${of}-pay`} name="payInfo" required rows={4} maxLength={1000} defaultValue={o.payInfo ?? business.marketPayInfo ?? ""} className="input" aria-describedby={`${of}-pay-help ${of}-pay-problem`} />
        <p id={`${of}-pay-help`} className="mt-1 text-sm text-stone-600">
          For example your bank, account name and number, or PayPal. Only this buyer sees it, once you both agree. Never write a password or a card number.
        </p>
        <FieldError name="payInfo" id={`${of}-pay-problem`} />
      </div>}
    </>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/market-orders" className="inline-flex min-h-[44px] items-center text-sm text-stone-600 underline underline-offset-4 hover:no-underline">
          All marketplace orders
        </Link>
        <h1 className="page-title">Order {o.number}</h1>
      </div>

      <section aria-label="Where it stands" className={`rounded-2xl border p-5 ${TONE[now.tone]}`}>
        <h2 className="font-semibold text-ink-900">{now.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-stone-700">{now.text}</p>
        {(o.status === "ASKED" || o.status === "COUNTERED") && !isOver(o) && <p className="mt-1 text-sm text-stone-600">Open until {formatDate(o.answerBy)}.</p>}
      </section>

      {shopify && !isOver(o) && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
          This piece is in {keeper ? `the Shopify shop of ${business.name}` : "your Shopify shop"} too. When you say yes, {keeper ? "ask them to take one off the stock" : "take one off the stock"}{" "}
          <a href={shopify.link} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4 hover:no-underline">
            there
          </a>{" "}
          as well, so that it isn&apos;t sold twice.
        </p>
      )}

      <section className="card" aria-label="The piece">
        <div className="flex items-center gap-4">
          <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100 text-stone-400">
            {o.itemImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={o.itemImage} alt="" className="h-full w-full object-cover" />
            ) : (
              <GemflowMark size={28} />
            )}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{o.itemName}</p>
            <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">No. {o.itemSku}</p>
          </div>
        </div>
        {o.lettering && (
          <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-ink-900">
            <h3 className="mb-1 text-stone-600">The buyer wants this on it</h3>
            <OrderedLettering text={o.lettering} design={o.letteringDesign}>
              {!keeper && canUseNameNecklaces(session.roles) && canOpen(session.tools, "/name-necklaces") && (
                <Link href={`/name-necklaces?${new URLSearchParams({ name: o.lettering, ...(o.letteringDesign ? { design: String(o.letteringDesign) } : {}) })}`} className="inline-flex min-h-[44px] items-center font-medium text-brand-700 underline underline-offset-4 hover:no-underline">
                  Open in Name Necklace fonts
                </Link>
              )}
            </OrderedLettering>
          </div>
        )}
        <dl className="mt-4 text-sm">
          {o.askingPrice !== null && o.askingPrice !== o.amount && <Row label="Your price" value={formatMoney(o.askingPrice, currency)} />}
          <Row label={o.status === "ASKED" && o.isOffer ? "The buyer offers" : "Price"} value={price} strong />
          {o.deliveryCost !== null && <Row label="Delivery" value={formatMoney(o.deliveryCost, currency)} />}
          {together && <Row label="Together" value={together} strong />}
        </dl>
      </section>

      {sellerMay(o, "accept") && (
        <section className="card" aria-labelledby="yes">
          <h2 id="yes" className="section-title mb-4">
            Say yes
          </h2>
          <FieldForm action={act("accept")} submit={`Yes, sell it for ${price}`} pending="Saving…" className="public-form space-y-4" buttonClassName={MAIN} errorClassName={ERROR}>
            {terms("yes")}
            <p className="text-sm text-stone-600">The piece is then kept for this buyer, and nobody else can order it.</p>
          </FieldForm>
        </section>
      )}
      {sellerMay(o, "counter") && (
        <details className="card">
          <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Name another price</summary>
          <FieldForm action={act("counter")} submit="Send my price" pending="Sending…" className="public-form mt-3 space-y-4" buttonClassName={MAIN} errorClassName={ERROR}>
            <div>
              <label className="label" htmlFor="counter-amount">
                Your price in {o.currency}, without delivery
              </label>
              <input id="counter-amount" name="amount" inputMode="decimal" required maxLength={16} autoComplete="off" className="input max-w-[12rem]" aria-describedby="amount-problem" />
              <FieldError name="amount" />
            </div>
            {terms("counter")}
          </FieldForm>
        </details>
      )}
      {sellerMay(o, "decline") && (
        <details className="card">
          <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Say no</summary>
          <FieldForm action={act("decline")} submit="No, thank you" pending="Sending…" className="public-form mt-3 space-y-4" buttonClassName={OTHER} errorClassName={ERROR}>
            <div>
              <label className="label" htmlFor="decline-reason">
                Why, if you want to say
              </label>
              <input id="decline-reason" name="reason" maxLength={300} className="input" aria-describedby="decline-reason-problem" />
              <FieldError name="reason" id="decline-reason-problem" />
            </div>
          </FieldForm>
        </details>
      )}

      {(sellerMay(o, "paid") || sellerMay(o, "sent")) && (
        <section className="card space-y-6" aria-labelledby="next">
          <h2 id="next" className="section-title">
            Next steps
          </h2>
          {sellerMay(o, "paid") && keeper && <p className="text-sm leading-relaxed text-stone-700">The money goes to {business.name}. They mark it here when it has arrived; wait for that before you send the piece.</p>}
          {sellerMay(o, "paid") && !keeper && (
            <div>
              <p className="mb-3 text-sm leading-relaxed text-stone-700">
                {together ? `${together} in all. ` : ""}Look in your own bank or payment account. A picture of a payment is not the money.
              </p>
              <FieldForm action={act("paid")} submit="The money has arrived" pending="Saving…" buttonClassName={o.buyerSaysPaidAt ? MAIN : OTHER} errorClassName={ERROR}>
                {null}
              </FieldForm>
            </div>
          )}
          {sellerMay(o, "sent") && (
            <FieldForm action={act("sent")} submit="I have sent it" pending="Saving…" className="public-form space-y-4" buttonClassName={o.paidAt ? MAIN : OTHER} errorClassName={ERROR}>
              <div>
                <label className="label" htmlFor="sent-how">
                  Courier and tracking number
                </label>
                <input id="sent-how" name="how" required={o.throughUs} maxLength={300} autoComplete="off" className="input" aria-describedby="sent-how-problem" />
                <FieldError name="how" id="sent-how-problem" />
                {o.throughUs && !own && !keeper && <p className="mt-1 text-sm text-stone-600">The buyer reads it too. The days until you are paid count from {plan.trusted ? "today" : "the day the buyer says it has arrived"}.</p>}
                {!o.paidAt && <p className="mt-1 text-sm font-medium text-amber-800">{keeper ? `${business.name} hasn't marked the money as arrived yet.` : "You haven't marked the money as arrived yet."}</p>}
                <p className="mt-1 text-sm text-stone-600">Gems that leave Sri Lanka need an export licence and papers from the NGJA. Other countries have their own rules.</p>
              </div>
            </FieldForm>
          )}
        </section>
      )}

      {o.throughUs && o.paidAt && !keeper && (
        <section className="card" aria-labelledby="money">
          <h2 id="money" className="section-title">
            Your money
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-stone-700">{moneyWords(o, own, plan)}</p>
          {!own && !account && !o.shopPaidAt && !o.refundedAt && (
            <p className="mt-2 rounded-lg bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
              We don&apos;t know your bank account yet.{" "}
              <Link href="/market-orders#account" className="font-medium underline underline-offset-4 hover:no-underline">
                Write it down
              </Link>
              , or we can&apos;t send it.
            </p>
          )}
          {!own && o.payAmount !== null && o.payCurrency && (
            <dl className="mt-3 text-sm">
              <Row label="The buyer paid" value={formatMoney(o.payAmount, asCurrency(o.payCurrency))} />
              <Row label={`We keep ${percent(o.commissionRate ?? 0)} of the price`} value={`− ${formatMoney(o.commission ?? 0, asCurrency(o.payCurrency))}`} />
              <Row label={`Card payment, ${percent(o.cardRate ?? 0)}`} value={`− ${formatMoney(o.cardCost ?? 0, asCurrency(o.payCurrency))}`} />
              <Row label="For you" value={formatMoney(o.shopPaidAmount ?? o.shopShare ?? 0, asCurrency(o.payCurrency))} strong />
            </dl>
          )}
        </section>
      )}

      {invoice && (
        <section className="card" aria-labelledby="invoice">
          <h2 id="invoice" className="section-title">
            Invoice
          </h2>
          {o.saleId ? (
            <Link href={`/sales/${o.saleId}`} className={`${OTHER} mt-3`}>
              Open the invoice
            </Link>
          ) : (
            <>
              <p className="mt-1 text-sm leading-relaxed text-stone-700">Record the sale, so your stock and accounts are right. The piece, price and buyer are filled in for you.</p>
              <Link href={`/sales/new?marketOrderId=${o.id}`} className={`${OTHER} mt-3`}>
                Record the sale
              </Link>
            </>
          )}
        </section>
      )}

      <section className="card" aria-labelledby="buyer">
        <h2 id="buyer" className="section-title">
          The buyer
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-900 [overflow-wrap:anywhere]">
          {o.buyerName}
          <br />
          {seesAddress && (
            <>
              <span className="whitespace-pre-line">{o.buyerAddress}</span>
              <br />
            </>
          )}
          {o.buyerCountry}
        </p>
        {seesAddress ? (
          <a href={`https://wa.me/${o.buyerPhone}?text=${encodeURIComponent(`Hello, this is ${shopName} about order ${o.number} on GemLog Marketplace: ${o.itemName}.`)}`} target="_blank" rel="noopener noreferrer" className={`${OTHER} mt-3 gap-2`}>
            <WhatsappLogo size={18} aria-hidden="true" />
            WhatsApp +{o.buyerPhone}
          </a>
        ) : (
          <p className="mt-2 text-sm text-stone-600">You see the address and phone number while there is an agreement.</p>
        )}
      </section>

      <section className="card" aria-labelledby="promise">
        <h2 id="promise" className="section-title">
          What the buyer was told
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-700">“{returnWords(o)}”</p>
        {o.returnNote && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{o.returnNote}</p>}
        {until && <p className="mt-1 text-sm font-medium text-ink-900">They can ask until {formatDate(until)}.</p>}
        {([["How you send", o.deliveryPolicy], ["Your terms", o.shopTerms]] as const).map(([title, text]) => text && (
          <div key={title} className="mt-4 text-sm leading-relaxed">
            <h3 className="font-medium text-ink-900">{title}</h3>
            <p className="whitespace-pre-line text-stone-700 [overflow-wrap:anywhere]">{text}</p>
          </div>
        ))}
      </section>

      {o.review && (
        <section id="review" className="card scroll-mt-4" aria-labelledby="review-title">
          <h2 id="review-title" className="section-title">
            The buyer&apos;s review
          </h2>
          <p className="mt-2 text-sm font-medium text-ink-900">
            {o.review.stars} of 5, {STAR_WORDS[o.review.stars].toLowerCase()}
          </p>
          {o.review.body && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{o.review.body}</p>}
          {o.review.hiddenAt && <p className="mt-1 text-sm text-stone-600">Our team has hidden this review. Buyers don&apos;t see it.</p>}
          <FieldForm key={o.review.answeredAt?.getTime() ?? 0} action={answerBuyerReview.bind(null, o.id)} submit={o.review.answer ? "Change my answer" : "Answer it"} pending="Saving…" className="public-form mt-4 space-y-3" buttonClassName={OTHER} errorClassName={ERROR}>
            <div>
              <label className="label" htmlFor="answer">
                Your answer. Everybody can read it under the review
              </label>
              <textarea id="answer" name="answer" required rows={3} maxLength={REVIEW_LENGTH} defaultValue={o.review.answer ?? ""} className="input" aria-describedby="answer-problem" />
              <FieldError name="answer" />
            </div>
          </FieldForm>
          <p className="mt-3 text-sm text-stone-600">
            Reviews stay, also the bad ones. If one insults you or isn&apos;t about this order,{" "}
            <Link href="/help?product=gemlog-os" className="font-medium text-brand-700 underline">
              tell us
            </Link>
            .
          </p>
        </section>
      )}

      <section id="messages" className="card scroll-mt-4" aria-labelledby="messages-title">
        <h2 id="messages-title" className="section-title mb-4">
          Messages and history
        </h2>
        <div className="text-sm">
          <OrderNotes notes={o.notes} reader="SELLER" shopName={shopName} buyerName={o.buyerName} muted="text-stone-600" />
        </div>
        {mayWrite(o) && (
          <FieldForm key={o.notes.filter((n) => n.author === "SELLER" && !n.event).length} action={writeToBuyer.bind(null, o.id)} submit="Send" pending="Sending…" className="public-form mt-5 space-y-3" buttonClassName={OTHER} errorClassName={ERROR}>
            <div>
              <label className="label" htmlFor="body">
                Write to the buyer
              </label>
              <textarea id="body" name="body" required rows={3} maxLength={NOTE_LENGTH} className="input" aria-describedby="body-problem" />
              <FieldError name="body" />
            </div>
          </FieldForm>
        )}
      </section>

      {sellerMay(o, "cancel") && keeper && o.paidAt && <p className="card text-sm text-stone-700">The buyer has paid. If the order has to be cancelled, ask {business.name}: they give the money back.</p>}
      {sellerMay(o, "cancel") && !(keeper && o.paidAt) && (
        <details className="card">
          <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ink-900">Cancel this order</summary>
          <FieldForm action={act("cancel")} submit="Cancel the order" pending="Saving…" className="public-form mt-3 space-y-4" buttonClassName="btn-danger min-h-[44px]" errorClassName={ERROR}>
            <div>
              <label className="label" htmlFor="cancel-reason">
                Why? The buyer reads this
              </label>
              <input id="cancel-reason" name="reason" required maxLength={300} className="input" aria-describedby="cancel-reason-problem" />
              <FieldError name="reason" id="cancel-reason-problem" />
            </div>
            <p className="text-sm text-stone-600">The piece goes back on sale. {o.throughUs ? "If the buyer has paid, we give the money back." : "If the buyer has paid, send the money back."}</p>
          </FieldForm>
        </details>
      )}
    </div>
  );
}

/** When the shop gets its share, or that it has. */
function moneyWords(o: Parameters<typeof payStage>[0] & { shopPaidHow: string | null; bankAskedTo: string | null }, own: boolean, plan: ShopPlan): string {
  const stage = payStage(o, plan);
  if (stage === "refunded") return "The buyer got the money back.";
  if (stage === "refund") return "The order is cancelled, so the buyer gets the money back from us.";
  if (stage === "held") return o.shopPaidAt ? `We sent it to you on ${formatDate(o.shopPaidAt)}, but the buyer says something is wrong. If the buyer gets the money back, you return your part to us.` : "The buyer says something is wrong, so we keep it until that is settled.";
  if (own) return "It is in your own Shopify store.";
  if (stage === "done") return `We sent it to you on ${formatDate(o.shopPaidAt!)}${o.shopPaidHow ? `: ${o.shopPaidHow}` : "."}`;
  if (stage === "due") return "We send it to you now. Allow a few working days.";
  if (stage === "asked") return `On ${formatDate(o.bankAskedAt!)} we asked our bank to send it to ${o.bankAskedTo}. Allow a few working days.`;
  const from = payoutFrom(o, plan);
  if (!from) return `We have it. Send the piece; you get your part ${paidWhen(plan, o.returnDays, "you")}.`;
  return `Our bank is asked on ${formatDate(from)}${plan.trusted || o.receivedAt ? "" : `, ${DAYS_AFTER_SENDING} days after you sent it, or sooner once the buyer says that it has arrived`}. Allow a few working days after that.`;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 border-t border-stone-100 py-2">
      <dt className="text-stone-600">{label}</dt>
      <dd className={`ml-auto text-right ${strong ? "font-semibold text-ink-900" : ""}`}>{value}</dd>
    </div>
  );
}
