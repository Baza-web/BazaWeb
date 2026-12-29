import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { WhatsappLogo } from "@/components/icons";
import { MarketShell } from "@/components/market/MarketShell";
import { LawFirst, ShopWords } from "@/components/market/Policies";
import { OrderedLettering } from "@/components/market/OrderedLettering";
import { OrderNotes } from "@/components/market/OrderNotes";
import { ReturnPromise, Stars } from "@/components/market/Trust";
import { FORM_ERROR, HELP, LABEL, PROBLEM, TEXTAREA } from "@/components/market/form";
import { HEADING, PRIMARY, SECONDARY, TITLE } from "@/components/market/look";
import { requireBuyer } from "@/lib/buyer";
import { asCurrency } from "@/lib/currency";
import { NOTE_LENGTH, buyerMay, isOver, mayWrite, stateWords, type BuyerMove } from "@/lib/marketOrderRules";
import { REVIEW_LENGTH, STARS, STAR_WORDS, mayReview, returnUntil } from "@/lib/marketTrustRules";
import { checkPayments, payPlans } from "@/lib/marketCheckout";
import { buyerOrder, orderShopName } from "@/lib/marketOrders";
import { letteringWords } from "@/lib/nameNecklace";
import { paidWhen } from "@/lib/marketPayRules";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { formatDate, formatMoney } from "@/lib/utils";
import { moveMyOrder, reviewOrder, somethingIsWrong, writeToShop } from "../actions";

export const metadata: Metadata = { title: "My order", robots: { index: false } };

const TONE = { act: "border-paper-red", good: "border-emerald-700", wait: "border-paper-blue", over: "border-paper-muted" };

export default async function MyOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  if (!(await isMarketplaceHost())) notFound();
  const { id } = await params;
  const buyer = await requireBuyer(`/my-orders/${id}`);
  const [first, stocked, said] = await Promise.all([buyerOrder(buyer.id, id), marketplaceCategories(), searchParams]);
  // Back from the payment page: look now, not at the next round of the timer.
  const asked = first?.throughUs && first.payDraftId && !first.paidAt ? await checkPayments([id]) : null;
  const o = asked ? await buyerOrder(buyer.id, id) : first;
  if (!o) notFound();
  const currency = asCurrency(o.currency);
  const now = stateWords(o, "BUYER");
  const plan = o.throughUs ? (await payPlans([o.businessId])).get(o.businessId) : undefined;
  const known = o.deliveryCost !== null;
  const until = returnUntil(o);
  const { review } = o;
  const agreed = o.acceptedAt !== null && o.status !== "CANCELLED";
  const chat = o.business.whatsappContactNumber ? `https://wa.me/${o.business.whatsappContactNumber}?text=${encodeURIComponent(`Hi, this is about order ${o.number} on GemLog Marketplace: ${o.itemName}${o.lettering ? `, with ${letteringWords(o.lettering, o.letteringDesign)}` : ""}.`)}` : null;
  const button = (move: BuyerMove, label: string, look = `${PRIMARY} w-full sm:w-auto`) =>
    buyerMay(o, move) && (
      <FieldForm action={moveMyOrder.bind(null, o.id, move)} submit={label} pending="One moment…" buttonClassName={look} errorClassName={FORM_ERROR}>
        {null}
      </FieldForm>
    );

  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-3xl px-4 pt-4 sm:px-6">
        <Link href="/my-orders" className="inline-flex min-h-[44px] items-center text-[15px] text-paper-muted underline underline-offset-4 hover:no-underline">All my orders</Link>
        <h1 className={`mt-1 ${TITLE}`}>Order {o.number}</h1>
        {said.new && !isOver(o) && o.status === "ASKED" && (
          <p role="status" className="mt-4 bg-paper-pale px-4 py-3">Sent. This page is where the answer comes, so keep it. You can always find it under My orders.</p>
        )}

        <section aria-label="Where it stands" className={`mt-5 border border-l-8 p-5 ${TONE[now.tone]}`}>
          <h2 className="text-xl font-bold">{now.title}</h2>
          <p className="mt-1 leading-relaxed">{now.text}</p>
          {(o.status === "ASKED" || o.status === "COUNTERED") && !isOver(o) && <p className="mt-1 text-[15px] text-paper-muted">Open until {formatDate(o.answerBy)}.</p>}
          {o.status === "SENT" && o.sentHow && <p className="mt-2 leading-relaxed [overflow-wrap:anywhere]"><strong>How it was sent:</strong> {o.sentHow}</p>}
          {agreed && o.payInfo && !o.paidAt && (
            <div className="mt-4 border-t border-paper-line pt-3">
              <h3 className="font-bold">How to pay {orderShopName(o)}</h3>
              <p className="mt-1 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{o.payInfo}</p>
              <p className="mt-3 text-[15px] leading-relaxed text-paper-muted">You pay the shop itself; GemLog Marketplace can&apos;t get the money back for you. If you don&apos;t know this shop, ask for the lab report or a video first, and choose a way to pay that protects buyers.</p>
            </div>
          )}
          {buyerMay(o, "pay") && (
            <div className="mt-4 border-t border-paper-line pt-3">
              <h3 className="font-bold">You pay GemLog Marketplace, not the shop</h3>
              <p className="mt-1 leading-relaxed">The button opens the checkout of Baza Boutique, the company behind this marketplace. It shows the price in its own currency, at today&apos;s rate. {plan && `We pay the shop ${paidWhen(plan, o.returnDays, "the shop")}.`} If something is wrong, tell us on this page at once: money that hasn&apos;t gone to the shop yet stays with us until it is settled.</p>
              <p className="mt-2 text-[15px] leading-relaxed text-paper-muted">Never pay this shop another way for this order: then we can&apos;t help you.</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3 empty:hidden">
            {button("pay", `Pay ${formatMoney(o.amount + (o.deliveryCost ?? 0), currency)}`)}
            {button("agree", `Agree, ${formatMoney(o.amount + (o.deliveryCost ?? 0), currency)}`)}
            {button("says-paid", "I have paid")}
            {button("arrived", "It has arrived")}
          </div>
        </section>

        <section aria-label="The piece" className="mt-6 flex gap-4">
          <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden bg-paper-pale">
            {o.itemImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={o.itemImage} alt="" className="h-full w-full object-cover" />
            ) : (
              <GemflowMark size={32} tone="light" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-lg font-bold leading-tight [overflow-wrap:anywhere]">{o.itemName}</p>
            <p className="text-[15px] text-paper-muted [overflow-wrap:anywhere]">No. {o.itemSku}</p>
            <p className="text-[15px] [overflow-wrap:anywhere]">Sold by {orderShopName(o)}</p>
          </div>
        </section>
        {o.lettering && (
          <section aria-label="On the piece" className="mt-4 rounded-2xl border border-paper-line p-4">
            <h2 className="mb-1 text-[15px] text-paper-muted">You want this on it</h2>
            <OrderedLettering text={o.lettering} design={o.letteringDesign} />
          </section>
        )}
        <dl className="mt-4 border-t border-paper-ink">
          {o.askingPrice !== null && o.askingPrice !== o.amount && <Line label="Shop's price" value={formatMoney(o.askingPrice, currency)} />}
          <Line label={o.status === "ASKED" && o.isOffer ? "Your offer" : "Price"} value={formatMoney(o.amount, currency)} />
          <Line label="Delivery" value={known ? formatMoney(o.deliveryCost!, currency) : "The shop tells you"} />
          {known && <Line label="Together" value={formatMoney(o.amount + o.deliveryCost!, currency)} strong />}
          <Line label="Goes to" value={`${o.buyerName}\n${o.buyerAddress}\n${o.buyerCountry}`} />
        </dl>

        {buyerMay(o, "cancel") && (
          <details className="mt-4">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] underline underline-offset-4">{o.status === "COUNTERED" ? "I don't want it at this price" : "Cancel this order"}</summary>
            <div className="mt-2 rounded-2xl border border-paper-line p-5">
              <p className="mb-3 text-[15px]">The shop is told, and the order is closed.</p>
              {button("cancel", o.status === "COUNTERED" ? "No, thank you" : "Yes, cancel it", SECONDARY)}
            </div>
          </details>
        )}

        {buyerMay(o, "problem") && (
          <details className="mt-4 rounded-2xl border border-paper-line px-5 py-2">
            <summary className="flex min-h-[44px] cursor-pointer items-center font-bold">Something is wrong with this order</summary>
            <p className="mb-3 mt-1 leading-relaxed">It never came, it is broken, or it isn&apos;t what the shop described. {o.shopPaidAt || o.bankAskedAt ? "Tell us, and we talk to the shop." : "Tell us, and we keep the money until it is settled."} The shop reads it too.</p>
            <FieldForm action={somethingIsWrong.bind(null, o.id)} submit="Send it" pending="Sending…" className="mb-3 space-y-3" buttonClassName={SECONDARY} errorClassName={FORM_ERROR}>
              <div>
                <label className={LABEL} htmlFor="wrong">What is wrong?</label>
                <textarea id="wrong" name="wrong" required rows={3} maxLength={NOTE_LENGTH} className={TEXTAREA} aria-describedby="wrong-problem" />
                <FieldError name="wrong" className={PROBLEM} />
              </div>
            </FieldForm>
          </details>
        )}

        <section aria-labelledby="back-title" className="mt-8">
          <h2 id="back-title" className="mb-2 text-xl font-bold tracking-tight">Sending it back</h2>
          {until && <p className="mb-2 font-bold">You can ask until {formatDate(until)}. Write to the shop below.</p>}
          <ReturnPromise rules={o} muted="text-paper-muted" />
        </section>
        {(o.deliveryPolicy || o.shopTerms) && (
          <details className="mt-4 border-t border-paper-line">
            <summary className="min-h-[48px] cursor-pointer py-3 font-bold">What the shop said about sending and its terms</summary>
            {o.deliveryPolicy && <ShopWords>{o.deliveryPolicy}</ShopWords>}
            {o.shopTerms && <div className="mt-4"><ShopWords>{o.shopTerms}</ShopWords></div>}
            <LawFirst />
          </details>
        )}

        {mayReview(o) && (
          <section id="review" aria-labelledby="review-title" className="mt-8 scroll-mt-4 rounded-2xl border border-paper-line p-5">
            <h2 id="review-title" className={HEADING}>{review ? "Your review" : "How was it?"}</h2>
            {review && (
              <div className="mt-2">
                <p className="flex flex-wrap items-center gap-x-3"><Stars of={review.stars} /><strong>{STAR_WORDS[review.stars]}</strong></p>
                {review.body && <p className="mt-2 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{review.body}</p>}
                {review.answer && <p className="mt-3 whitespace-pre-line border-l-4 border-paper-blue pl-4 leading-relaxed [overflow-wrap:anywhere]"><strong className="block">{orderShopName(o)} answered</strong>{review.answer}</p>}
                {review.hiddenAt && <p className="mt-3 text-[15px] text-paper-red">Our team has hidden this review. Buyers don&apos;t see it.</p>}
              </div>
            )}
            <ReviewBox open={!review}>
              <FieldForm key={review?.updatedAt.getTime() ?? 0} action={reviewOrder.bind(null, o.id)} submit={review ? "Save" : "Send my review"} pending="Saving…" className="mt-3 space-y-5" buttonClassName={review ? SECONDARY : PRIMARY} errorClassName={FORM_ERROR}>
                <fieldset aria-describedby="stars-problem">
                  <legend className={LABEL}>The piece and the shop together</legend>
                  <div className="border-t border-paper-ink">
                    {STARS.map((n) => (
                      <label key={n} className="flex min-h-[44px] cursor-pointer items-center gap-3 border-b border-paper-line px-2 hover:bg-paper-pale has-[:checked]:bg-paper-pale">
                        <input type="radio" name="stars" value={n} defaultChecked={review?.stars === n} className="h-5 w-5 shrink-0 accent-paper-blue" />
                        <Stars of={n} />
                        <span className="font-medium">{STAR_WORDS[n]}</span>
                      </label>
                    ))}
                  </div>
                  <FieldError name="stars" className={PROBLEM} />
                </fieldset>
                <div>
                  <label className={LABEL} htmlFor="review-words">In your words, if you like</label>
                  <textarea id="review-words" name="review" rows={3} maxLength={REVIEW_LENGTH} defaultValue={review?.body ?? undefined} className={TEXTAREA} aria-describedby="review-help review-problem" />
                  <p id="review-help" className={HELP}>Everybody can read it, with your country and the name of the piece. Your name and the price aren&apos;t shown.</p>
                  <FieldError name="review" className={PROBLEM} />
                </div>
              </FieldForm>
            </ReviewBox>
          </section>
        )}

        <section id="messages" aria-labelledby="messages-title" className="mt-8 scroll-mt-4 border-t border-paper-ink pt-4">
          <h2 id="messages-title" className={`mb-4 ${HEADING}`}>You and {orderShopName(o)}</h2>
          <OrderNotes notes={o.notes} reader="BUYER" shopName={orderShopName(o)} buyerName={o.buyerName} muted="text-paper-muted" />
          {mayWrite(o) && (
            <FieldForm key={o.notes.filter((n) => n.author === "BUYER" && !n.event).length} action={writeToShop.bind(null, o.id)} submit="Send" pending="Sending…" className="mt-6 space-y-3" buttonClassName={SECONDARY} errorClassName={FORM_ERROR}>
              <div>
                <label className={LABEL} htmlFor="body">Write to the shop</label>
                <textarea id="body" name="body" required rows={3} maxLength={NOTE_LENGTH} className={TEXTAREA} aria-describedby="body-problem" />
                <FieldError name="body" className={PROBLEM} />
              </div>
            </FieldForm>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            {chat && (
              <a href={chat} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
                <WhatsappLogo size={18} aria-hidden="true" />
                WhatsApp the shop
              </a>
            )}
            <Link href="/help?product=gemlog-os" className={SECONDARY}>Tell us about a problem</Link>
          </div>
        </section>
      </div>
    </MarketShell>
  );
}

/** Open while there is no review yet; behind "Change it" afterwards. */
function ReviewBox({ open, children }: { open: boolean; children: React.ReactNode }) {
  if (open) return <>{children}</>;
  return (
    <details className="mt-2">
      <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] underline underline-offset-4">Change it</summary>
      {children}
    </details>
  );
}

function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 border-b border-paper-line py-2">
      <dt className="text-paper-muted">{label}</dt>
      <dd className={`ml-auto whitespace-pre-line text-right [overflow-wrap:anywhere] ${strong ? "text-lg font-bold" : ""}`}>{value}</dd>
    </div>
  );
}
