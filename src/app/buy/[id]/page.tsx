import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemflowMark } from "@/components/GemflowLogo";
import { PasswordBox } from "@/components/PasswordBox";
import { MarketShell } from "@/components/market/MarketShell";
import { OnThePiece, Plating, WishScope } from "@/components/market/OnThePiece";
import { platedChoices } from "@/components/market/platedChoices";
import { LawFirst, ShopWords } from "@/components/market/Policies";
import { RingSize } from "@/components/market/RingSize";
import { ReturnPromise } from "@/components/market/Trust";
import { FORM_ERROR, HELP, LABEL, PROBLEM, TEXTAREA } from "@/components/market/form";
import { FIELD, LINER, PRIMARY, TITLE } from "@/components/market/look";
import { getSession } from "@/lib/auth";
import { getBuyer } from "@/lib/buyer";
import { priceSeen, startsAt } from "@/lib/choices";
import { letteringFor } from "@/lib/lettering";
import { ANSWER_DAYS, NOTE_LENGTH } from "@/lib/marketOrderRules";
import { payingAt } from "@/lib/marketCheckout";
import { openOrderFor } from "@/lib/marketOrders";
import { NO_DELIVERY_WORDS, payWords, shopPromise } from "@/lib/shopPolicies";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { isMarketplaceHost, marketplaceCategories, publicItem } from "@/lib/storefront";
import { paidInStore } from "@/lib/shopifyBuy";
import { photoAt } from "@/lib/shopifyStones";
import { formatMoney } from "@/lib/utils";
import { WHATSAPP_HELP } from "@/lib/whatsappNumber";
import { payInStore, sendOrder } from "../../my-orders/actions";

export const metadata: Metadata = { title: "Buy on GemLog Marketplace", robots: { index: false } };

/** The one page of buying. Whoever has no account yet makes it here, with the order. */
export default async function BuyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ offer?: string; lettering?: string | string[]; design?: string | string[]; choice?: string | string[] }> }) {
  const { id } = await params;
  const item = (await isMarketplaceHost()) ? await publicItem({ id }) : null;
  if (!item || !item.takesOrders) notFound();
  const asked = await searchParams;
  const offering = asked.offer === "1" || !item.price;
  const lettering = item.personal ? await letteringFor([asked.lettering].flat()[0] ?? "") : null;
  const plated = platedChoices(item);
  const chosen = plated?.find((c) => c.value === [asked.choice].flat()[0]) ?? plated?.[0] ?? null;
  // What was chosen at the piece comes along when the buyer signs in or makes an offer instead.
  const wish = { ...(chosen ? { choice: chosen.value } : {}), ...(lettering?.text ? { lettering: lettering.text, design: [asked.design].flat()[0] ?? "" } : {}) };
  const buyHref = (offer: boolean) => { const query = new URLSearchParams({ ...(offer ? { offer: "1" } : {}), ...wish }).toString(); return `/buy/${item.id}${query && `?${query}`}`; };
  const [buyer, staff, stocked] = await Promise.all([getBuyer(), getSession(), marketplaceCategories()]);
  const open = buyer && (await openOrderFor(buyer.id, item.id));
  const from = startsAt(item.choices);
  const paying = await payingAt(item.business);
  const direct = offering ? null : await paidInStore(item);
  const price = item.price && `${from ? "from " : ""}${formatMoney(item.price.amount, item.price.currency)}`;
  const here = buyHref(offering && item.price !== null);
  const stop = direct ? null : open
    ? { title: "You have asked for this piece already", text: "See where it stands, or write to the shop there.", href: `/my-orders/${open.id}`, label: `Open order ${open.number}` }
    : staff?.businessId === item.businessId
      ? { title: "This piece is from your own shop", text: "Buyers see the order form here.", href: `/listing/${item.id}`, label: "Back to the piece" }
      : null;

  // The same in both forms: paying at once, and ordering from the shop.
  const pieceFields = (
    <>
      {plated && <Plating choices={plated} />}
      {item.choices.length > 0 && !plated && (
        <div>
          <label className={LABEL} htmlFor="choice">Which one would you like?</label>
          <select id="choice" name="choice" required defaultValue={item.choices.length === 1 ? item.choices[0].name : ""} className={FIELD} aria-describedby="choice-problem">
            <option value="" disabled>Choose one</option>
            {item.choices.map((c) => <option key={c.name} value={c.name}>{c.price ? `${c.name}, ${formatMoney(c.price.amount, c.price.currency)}` : c.name}</option>)}
          </select>
          <FieldError name="choice" className={PROBLEM} />
        </div>
      )}
      {lettering && <OnThePiece initial={lettering} chosen={Number(wish.design) || undefined} />}
    </>
  );
  const policies = (payText: string, title = "Before you order") => (
    <section aria-labelledby="policies" className="space-y-5 rounded-2xl border border-paper-line p-5">
      <h2 id="policies" className="font-gem text-2xl">{title}</h2>
      <div>
        <h3 className="mb-1 font-bold">Paying</h3>
        <ShopWords>{payText}</ShopWords>
      </div>
      <div>
        <h3 className="mb-1 font-bold">Sending</h3>
        <ShopWords>{item.business.deliveryPolicy ?? NO_DELIVERY_WORDS}</ShopWords>
      </div>
      <div>
        <h3 className="mb-1 font-bold">Sending it back</h3>
        <ReturnPromise rules={item.business} muted="text-paper-muted" />
      </div>
      {item.business.shopTerms && (
        <div>
          <h3 className="mb-1 font-bold">The shop&apos;s terms</h3>
          <ShopWords>{item.business.shopTerms}</ShopWords>
          <LawFirst />
        </div>
      )}
    </section>
  );
  const honeypot = (
    <div className="hidden" aria-hidden="true">
      <label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
    </div>
  );

  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto grid max-w-6xl gap-x-14 gap-y-8 px-4 pt-6 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:pt-10">
        <aside className={`self-start rounded-2xl p-3 sm:p-5 lg:sticky lg:top-6 lg:order-2 ${LINER}`} aria-label="The piece">
          <div className="rounded-2xl bg-paper-field p-4 text-paper-ink sm:p-5">
            <div className="flex gap-4">
              <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-paper-pale sm:h-28 sm:w-28">
                {item.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoAt(item.images[0], 300)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <GemflowMark size={36} tone="light" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-lg font-bold leading-tight [overflow-wrap:anywhere]">{item.name}</p>
                <p className="mt-1 text-[15px] text-paper-muted [overflow-wrap:anywhere]">{item.business.name}</p>
                <p className="mt-2 text-xl font-bold first-letter:uppercase">{price ?? PRICE_ON_REQUEST}</p>
              </div>
            </div>
            <Link href={`/listing/${item.id}`} className="mt-2 inline-flex min-h-[44px] items-center text-[15px] font-medium underline underline-offset-4 hover:no-underline">
              See all details again
            </Link>
            <ol className="hidden border-t border-paper-line pt-3 text-[15px] leading-relaxed lg:block">
              <Steps offering={offering} throughUs={paying.ours} direct={direct?.name} />
            </ol>
          </div>
        </aside>

        <div className="min-w-0">
          <h1 className={TITLE}>{offering ? "Make an offer" : direct ? "Buy this piece" : "Order this piece"}</h1>
          {stop ? (
            <div className="mt-6 max-w-xl rounded-2xl border border-paper-line p-5">
              <p className="text-lg font-bold">{stop.title}</p>
              <p className="mt-2 leading-relaxed">{stop.text}</p>
              <Link href={stop.href} className={`${PRIMARY} mt-4`}>{stop.label}</Link>
            </div>
          ) : direct ? (
            <>
              <p className="mt-3 max-w-xl text-[17px] leading-relaxed text-paper-muted">
                You pay now at {direct.name}&apos;s own checkout. Delivery is added there, and you see the full amount before you pay.
              </p>
              <p className="mt-1">
                <Link href={buyHref(true)} className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4 hover:no-underline">Or offer another price</Link>
              </p>
              <WishScope plated={chosen}>
              <FieldForm action={payInStore.bind(null, item.id)} submit={from ? "Pay now" : `Pay now, ${price}`} pending="Opening the checkout…" className="mt-4 max-w-xl space-y-6" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
                {pieceFields}
                {item.category === "RING" && <RingSize />}
                {policies(`You pay at ${direct.name}'s checkout, in ${item.currency}. It shows the ways to pay before you confirm. No account is needed on GemLog Marketplace.`, "Before you pay")}
                {honeypot}
              </FieldForm>
              </WishScope>
              <ol className="mt-8 max-w-xl border-t border-paper-line pt-3 text-[15px] leading-relaxed lg:hidden">
                <Steps offering={offering} throughUs={paying.ours} direct={direct.name} />
              </ol>
            </>
          ) : (
            <>
              <p className="mt-3 max-w-xl text-[17px] leading-relaxed text-paper-muted">
                You pay nothing now. The shop answers within {ANSWER_DAYS} days and tells you what delivery costs.
              </p>
              {item.price && (
                <p className="mt-1">
                  <Link href={buyHref(!offering)} className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4 hover:no-underline">
                    {offering ? from ? "Or order it at the shop's price" : `Or order it for ${price}` : "Or offer another price"}
                  </Link>
                </p>
              )}
              {buyer ? (
                <p className="mt-3 text-[15px]">Signed in as <strong className="[overflow-wrap:anywhere]">{buyer.email}</strong></p>
              ) : (
                <p className="mt-3 text-[15px]">
                  Bought here before?{" "}
                  <Link href={`/my-orders/sign-in?next=${encodeURIComponent(here)}`} className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4 hover:no-underline">Sign in</Link>
                </p>
              )}

              <WishScope plated={chosen}>
              <FieldForm key={String(offering)} action={sendOrder.bind(null, item.id, offering)} submit={offering ? "Send my offer" : from ? "Place order" : `Place order, ${price}`} pending="Sending…" className="mt-6 max-w-xl space-y-6" buttonClassName={`${PRIMARY} w-full`} errorClassName={FORM_ERROR}>
                {item.price && <input type="hidden" name="seen" value={priceSeen(item.price, item.choices)} />}
                <input type="hidden" name="promise" value={shopPromise(item.business)} />
                {pieceFields}
                {offering && (
                  <div>
                    <label className={LABEL} htmlFor="offer">Your offer in {item.currency}</label>
                    <input id="offer" name="offer" inputMode="decimal" required maxLength={16} autoComplete="off" className={FIELD} aria-describedby="offer-help offer-problem" />
                    <p id="offer-help" className={HELP}>For the piece only. Delivery comes on top.</p>
                    <FieldError name="offer" className={PROBLEM} />
                  </div>
                )}
                <fieldset className="space-y-5">
                  <legend className="mb-4 w-full border-b border-paper-ink pb-2 font-gem text-2xl">Where it goes</legend>
                  <div>
                    <label className={LABEL} htmlFor="name">Your name</label>
                    <input id="name" name="name" required maxLength={80} autoComplete="name" defaultValue={buyer?.name} className={FIELD} aria-describedby="name-problem" />
                    <FieldError name="name" className={PROBLEM} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor="phone">WhatsApp number</label>
                    <input id="phone" name="phone" type="tel" required maxLength={24} autoComplete="tel" placeholder="+" defaultValue={buyer ? `+${buyer.phone}` : undefined} className={FIELD} aria-describedby="phone-help phone-problem" />
                    <p id="phone-help" className={HELP}>{WHATSAPP_HELP}</p>
                    <FieldError name="phone" className={PROBLEM} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor="country">Country</label>
                    <input id="country" name="country" required maxLength={60} autoComplete="country-name" defaultValue={buyer?.country} className={FIELD} aria-describedby="country-problem" />
                    <FieldError name="country" className={PROBLEM} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor="address">Address, town and postcode</label>
                    <textarea id="address" name="address" required maxLength={400} rows={3} autoComplete="street-address" defaultValue={buyer?.address} className={TEXTAREA} aria-describedby="address-help address-problem" />
                    <p id="address-help" className={HELP}>The shop sees your name and country now. It gets your number and address only after you have both agreed.</p>
                    <FieldError name="address" className={PROBLEM} />
                  </div>
                  <div>
                    <label className={LABEL} htmlFor="words">A question or a wish, if you have one</label>
                    <textarea id="words" name="words" maxLength={NOTE_LENGTH} rows={2} className={TEXTAREA} aria-describedby="words-problem" />
                    <FieldError name="words" className={PROBLEM} />
                  </div>
                </fieldset>
                {policies(payWords(paying))}
                {!buyer && (
                  <fieldset className="space-y-5">
                    <legend className="mb-1 w-full border-b border-paper-ink pb-2 font-gem text-2xl">Your account</legend>
                    <p className="text-[15px] leading-relaxed text-paper-muted">So you can come back, read the answer and follow the parcel.</p>
                    <div>
                      <label className={LABEL} htmlFor="email">Email</label>
                      <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" className={FIELD} aria-describedby="email-help email-problem" />
                      <p id="email-help" className={HELP}>You sign in with it. The shop doesn&apos;t see it.</p>
                      <FieldError name="email" className={PROBLEM} />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="password">Choose a password</label>
                      <PasswordBox id="password" name="password" className={FIELD} describedBy="password-help password-problem" />
                      <p id="password-help" className={HELP}>At least 10 characters.</p>
                      <FieldError name="password" className={PROBLEM} />
                    </div>
                  </fieldset>
                )}
                {honeypot}
              </FieldForm>
              </WishScope>
              <ol className="mt-8 max-w-xl border-t border-paper-line pt-3 text-[15px] leading-relaxed lg:hidden">
                <Steps offering={offering} throughUs={paying.ours} />
              </ol>
            </>
          )}
        </div>
      </div>
    </MarketShell>
  );
}

function Steps({ offering, throughUs, direct }: { offering: boolean; throughUs: boolean; direct?: string }) {
  const steps = direct
    ? [`You go on to ${direct}'s checkout with this piece.`, "You pay there, and the receipt comes by email.", `${direct} sends it and writes to you about the delivery.`]
    : [
        offering ? "The shop says yes, names another price, or says no." : "The shop confirms your order and the delivery cost.",
        throughUs ? "The piece is kept for you, and you pay here on the marketplace." : "The piece is kept for you, and you see how to pay the shop.",
        throughUs ? "We keep the money until the piece is on its way, and longer when the shop is new." : "You pay the shop directly. GemLog Marketplace doesn't hold the money.",
        "The shop sends it, and you follow it under My orders.",
      ];
  return steps.map((text, i) => (
    <li key={text} className="flex gap-3 py-1.5">
      <span className="font-bold text-paper-blue" aria-hidden="true">{i + 1}</span>
      {text}
    </li>
  ));
}
