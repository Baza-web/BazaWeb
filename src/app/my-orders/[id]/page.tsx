import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { WhatsappLogo } from "@/components/icons";
import { MarketShell } from "@/components/market/MarketShell";
import { OrderNotes } from "@/components/market/OrderNotes";
import { FORM_ERROR, LABEL, PROBLEM, TEXTAREA } from "@/components/market/form";
import { PRIMARY, SECONDARY } from "@/components/market/look";
import { requireBuyer } from "@/lib/buyer";
import { asCurrency } from "@/lib/currency";
import { NOTE_LENGTH, buyerMay, isOver, mayWrite, stateWords, type BuyerMove } from "@/lib/marketOrderRules";
import { buyerOrder } from "@/lib/marketOrders";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { formatDate, formatMoney } from "@/lib/utils";
import { moveMyOrder, writeToShop } from "../actions";

export const metadata: Metadata = { title: "My order", robots: { index: false } };

const TONE = { act: "border-paper-red", good: "border-emerald-700", wait: "border-paper-blue", over: "border-paper-muted" };

export default async function MyOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  if (!(await isMarketplaceHost())) notFound();
  const { id } = await params;
  const buyer = await requireBuyer(`/my-orders/${id}`);
  const [o, stocked, said] = await Promise.all([buyerOrder(buyer.id, id), marketplaceCategories(), searchParams]);
  if (!o) notFound();
  const currency = asCurrency(o.currency);
  const now = stateWords(o, "BUYER");
  const known = o.deliveryCost !== null;
  const agreed = o.acceptedAt !== null && o.status !== "CANCELLED";
  const chat = o.business.whatsappContactNumber ? `https://wa.me/${o.business.whatsappContactNumber}?text=${encodeURIComponent(`Hi, this is about order ${o.number} on GemLog OS: ${o.itemName}.`)}` : null;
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
        <h1 className="mt-1 text-3xl font-bold leading-[1.05] tracking-tight sm:text-4xl">Order {o.number}</h1>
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
              <h3 className="font-bold">How to pay {o.business.name}</h3>
              <p className="mt-1 whitespace-pre-line font-label leading-relaxed [overflow-wrap:anywhere]">{o.payInfo}</p>
              <p className="mt-3 text-[15px] leading-relaxed text-paper-muted">You pay the shop itself; GemLog OS can&apos;t get the money back for you. If you don&apos;t know this shop, ask for the lab report or a video first, and choose a way to pay that protects buyers.</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3 empty:hidden">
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
            <p className="font-label text-[15px] text-paper-muted [overflow-wrap:anywhere]">No. {o.itemSku}</p>
            <p className="text-[15px] [overflow-wrap:anywhere]">Sold by {o.business.name}</p>
          </div>
        </section>
        <dl className="mt-4 border-t border-paper-ink font-label">
          {o.askingPrice !== null && o.askingPrice !== o.amount && <Line label="Shop's price" value={formatMoney(o.askingPrice, currency)} />}
          <Line label={o.status === "ASKED" && o.isOffer ? "Your offer" : "Price"} value={formatMoney(o.amount, currency)} />
          <Line label="Delivery" value={known ? formatMoney(o.deliveryCost!, currency) : "The shop tells you"} />
          {known && <Line label="Together" value={formatMoney(o.amount + o.deliveryCost!, currency)} strong />}
          <Line label="Goes to" value={`${o.buyerName}\n${o.buyerAddress}\n${o.buyerCountry}`} />
        </dl>

        {buyerMay(o, "cancel") && (
          <details className="mt-4">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] underline underline-offset-4">{o.status === "COUNTERED" ? "I don't want it at this price" : "Cancel this order"}</summary>
            <div className="mt-2 border border-paper-line p-4">
              <p className="mb-3 text-[15px]">The shop is told, and the order is closed.</p>
              {button("cancel", o.status === "COUNTERED" ? "No, thank you" : "Yes, cancel it", SECONDARY)}
            </div>
          </details>
        )}

        <section id="messages" aria-labelledby="messages-title" className="mt-8 scroll-mt-4 border-t border-paper-ink pt-4">
          <h2 id="messages-title" className="mb-4 text-2xl font-bold tracking-tight">You and {o.business.name}</h2>
          <OrderNotes notes={o.notes} reader="BUYER" shopName={o.business.name} buyerName={o.buyerName} muted="text-paper-muted" />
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

function Line({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 border-b border-paper-line py-2">
      <dt className="text-paper-muted">{label}</dt>
      <dd className={`ml-auto whitespace-pre-line text-right [overflow-wrap:anywhere] ${strong ? "text-lg font-bold" : ""}`}>{value}</dd>
    </div>
  );
}
