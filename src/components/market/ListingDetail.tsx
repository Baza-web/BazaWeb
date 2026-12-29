import Link from "next/link";
import { GemlogMarkPlain } from "@/components/GemlogSign";
import { PublicPrice } from "@/components/PublicPrice";
import { OutsideReportList, PublicCertificateList } from "@/components/certification/PublicCertificate";
import { CaretDown, ShieldCheck, WhatsappLogo } from "@/components/icons";
import { startsAt } from "@/lib/choices";
import { NOT_STATED, SELLER_STATED, gemDetailRows, needsTreatment } from "@/lib/gemDetails";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { isCheckedSeller } from "@/lib/marketTrustRules";
import { payingAt } from "@/lib/marketCheckout";
import { ANSWER_DAYS } from "@/lib/marketOrderRules";
import { NO_DELIVERY_WORDS, payWords } from "@/lib/shopPolicies";
import { paidInStore } from "@/lib/shopifyBuy";
import { buildWhatsAppLink, type PublicItem } from "@/lib/storefront";
import { formatMoney } from "@/lib/utils";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { PhotoGallery } from "./PhotoGallery";
import { OnThePiece, Plating, WishLink, WishScope } from "./OnThePiece";
import { platedChoices } from "./platedChoices";
import { LawFirst, ShopWords } from "./Policies";
import { SaveButton } from "./SaveButton";
import { ShopLogo } from "./ShopLogo";
import { CheckedSeller, RatingLine, ReturnPromise } from "./Trust";
import { LINER, PRIMARY, SECONDARY } from "./look";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details open className="group border-t border-paper-ink">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 text-xl font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <CaretDown size={18} aria-hidden="true" className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

/** One piece, the same on the marketplace and on a shop's own address. `saved` and `ordering` are only passed on the marketplace, where kept pieces and orders have their pages. */
export async function ListingDetail({ item, viewer, shopHref, saved, seenOn, ordering = false }: { item: PublicItem; viewer: ViewerMoney; shopHref: string; saved?: boolean; seenOn?: string; ordering?: boolean }) {
  const shop = item.business;
  const whatsappLink = buildWhatsAppLink(shop.whatsappContactNumber, item.name, item.sku, seenOn);
  const orders = ordering && item.takesOrders;
  const paying = orders ? await payingAt(shop) : { ours: false, ways: shop.payWays };
  const throughUs = paying.ours;
  // Paid for at once in the shop's own store, without an order here first.
  const direct = orders ? await paidInStore(item) : null;
  const plated = platedChoices(item);
  const loose = item.category === "LOOSE_STONE";
  const stated = gemDetailRows(item);
  const rows: { label: string; value: string | number | null; look?: boolean }[] = [
    { label: "Metal", value: [item.metalType, item.metalPurity].filter(Boolean).join(" ") },
    { label: "Weight", value: item.grossWeightG ? `${item.grossWeightG} g` : null },
    { label: "Gemstone", value: item.gemstoneType },
    { label: "Carat weight", value: item.caratWeight ? `${item.caratWeight} ct` : null },
    { label: "Clarity", value: item.clarity },
    { label: "Shape / cut", value: item.cut },
    // Silence is not "untreated": a loose stone with nothing stated says so.
    ...stated.map((r) => (r.label === "Treatment" ? { ...r, value: r.value ?? (needsTreatment(item) ? NOT_STATED : null), look: !item.treatment } : r)),
    // The seller's own word, until a lab we are connected to confirms it above.
    { label: "Lab report, says the seller", value: item.reports.length > 0 ? null : item.certification },
  ].filter((r) => r.value);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-14">
      <div className="min-w-0 md:sticky md:top-6 md:self-start">
        {item.images.length > 0 ? (
          <PhotoGallery images={item.images} name={item.name} spin={item.spinFiles.length > 0 ? { files: item.spinFiles, full: item.spinFull } : null} />
        ) : (
          <div className={`flex aspect-square w-full items-center justify-center rounded-2xl ${LINER}`}>
            <GemlogMarkPlain size={120} />
          </div>
        )}
      </div>

      <div className="min-w-0">
        <p className="text-[15px] text-paper-muted [overflow-wrap:anywhere]">No. {item.sku}</p>
        <h1 className={`mt-1 font-gem  [overflow-wrap:anywhere] ${item.name.length > 34 ? "text-[1.6rem] leading-[1.1] sm:text-3xl" : "text-[2.1rem] leading-[1.06] sm:text-5xl"}`}>{item.name}</h1>
        <div className="mt-4 font-gem text-3xl leading-tight">{item.price ? <PublicPrice price={item.price} viewer={viewer} from={startsAt(item.choices)} /> : PRICE_ON_REQUEST}</div>
        <p className="mt-1 text-[15px]">
          <Link href={shopHref} className="inline-flex min-h-[44px] items-center font-medium underline underline-offset-4 hover:no-underline">{shop.name}</Link>
          {item.quantity === 1 && item.choices.length === 0 && <span className="ml-3 text-paper-muted">Only 1 available</span>}
        </p>
        {ordering && (isCheckedSeller(shop.marketChecks) || item.rating) && (
          <p className="text-[15px]">
            <a href="#seller" className="inline-flex min-h-[44px] flex-wrap items-center gap-x-4 gap-y-1 hover:underline">
              {isCheckedSeller(shop.marketChecks) && <span className="inline-flex items-center gap-1.5 font-bold text-paper-blue"><ShieldCheck size={18} weight="fill" aria-hidden="true" />Checked seller</span>}
              {item.rating && <RatingLine rating={item.rating} />}
            </a>
          </p>
        )}

        {item.choices.length > 0 && !plated && (
          <div className="mt-3">
            <p className="text-[15px] font-bold">Choose from</p>
            <ul className="mt-1 border-b border-paper-line text-[15px]">
              {item.choices.map((c) => (
                <li key={c.name} className="flex flex-wrap justify-between gap-x-4 border-t border-paper-line py-2">
                  <span className="[overflow-wrap:anywhere]">{c.name}</span>
                  {c.price && <span className="ml-auto font-bold">{formatMoney(c.price.amount, c.price.currency)}</span>}
                </li>
              ))}
            </ul>
            {orders && <p className="mt-2 text-[15px] text-paper-muted">You pick one when you order.</p>}
          </div>
        )}
        <WishScope plated={plated?.[0]}>
        <div className="mt-3 space-y-3">
          {plated && <Plating choices={plated} />}
          {item.personal && <OnThePiece />}
          {orders && (
            <>
              {item.price && <WishLink href={`/buy/${item.id}`} className={`${PRIMARY} w-full`}>Buy it</WishLink>}
              <WishLink href={`/buy/${item.id}?offer=1`} className={`${item.price ? SECONDARY : PRIMARY} w-full`}>Make an offer</WishLink>
              <p className="text-[15px] leading-relaxed text-paper-muted">{direct ? `Buy it and you pay at ${direct.name}'s checkout. With an offer, the shop answers first.` : "You pay nothing now. The shop answers first."}</p>
            </>
          )}
          {whatsappLink ? (
            <WishLink href={whatsappLink} target="_blank" rel="noopener noreferrer" className={`${orders ? SECONDARY : PRIMARY} w-full`}>
              <WhatsappLogo size={20} aria-hidden="true" />
              Message the seller on WhatsApp
            </WishLink>
          ) : (
            <p className="rounded-2xl bg-paper-pale px-4 py-3 text-[15px]">This shop hasn&apos;t added a contact number yet.</p>
          )}
          {saved !== undefined && <SaveButton itemId={item.id} name={item.name} initial={saved} wide />}
        </div>
        </WishScope>

        <PublicCertificateList certificates={item.certificates} />
        <OutsideReportList reports={item.reports} />

        <div className="mt-6 border-b border-paper-ink">
          {rows.length > 0 && (
            <Section title="Item details">
              <dl className="text-[17px]">
                {rows.map((r) => (
                  <div key={r.label} className="flex flex-wrap justify-between gap-x-4 border-t border-paper-line py-2.5">
                    <dt className="text-paper-muted">{r.label}</dt>
                    <dd className={`ml-auto text-right font-semibold [overflow-wrap:anywhere] ${r.look ? "text-paper-red" : ""}`}>{r.value}</dd>
                  </div>
                ))}
              </dl>
              {(loose || stated.some((r) => r.value)) && <p className="mt-3 text-[15px] leading-relaxed text-paper-muted">{SELLER_STATED}</p>}
              {item.certification && item.certificates.length + item.reports.length === 0 && (
                <p className="mt-2 text-[15px] leading-relaxed text-paper-muted">We haven&apos;t confirmed this report. Ask the seller for its number, and look it up on the lab&apos;s own website before you pay.</p>
              )}
            </Section>
          )}
          {item.onlineDescription && (
            <Section title="About this piece">
              <p className="whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{item.onlineDescription}</p>
            </Section>
          )}
          <Section title="Sending it back">
            <ReturnPromise rules={shop} muted="text-paper-muted" />
          </Section>
          <Section title="Paying and sending">
            <div className="space-y-3">
              <ShopWords>{direct ? `You pay at ${direct.name}'s checkout, in ${item.currency}. With an offer, you pay after the shop has said yes.` : payWords(paying)}</ShopWords>
              <ShopWords>{shop.deliveryPolicy ?? NO_DELIVERY_WORDS}</ShopWords>
            </div>
          </Section>
          {shop.shopTerms && (
            <Section title="The shop's terms">
              <ShopWords>{shop.shopTerms}</ShopWords>
              <LawFirst />
            </Section>
          )}
          <Section title="How buying works">
            {orders && direct && (
              <p className="mb-3 leading-relaxed">
                Buy it and you go straight to {direct.name}&apos;s checkout: you pay there, the receipt comes by email, and the shop sends the piece. Or offer your price: the shop has {ANSWER_DAYS} days to answer.
              </p>
            )}
            {orders && !direct && (
              <p className="mb-3 leading-relaxed">
                Order the piece or offer your price. The shop has {ANSWER_DAYS} days to say yes and tell you what delivery costs. Then the piece is kept for you, you pay, and the shop sends it. You follow it all under My orders.
              </p>
            )}
            <p className="leading-relaxed">
              {direct ? `The shop sells you the piece and sends it. The payment goes to ${direct.name}.` : throughUs ? "The shop sells you the piece and sends it. You pay on GemLog Marketplace. We keep the money until the piece is on its way, and longer when the shop is new." : "You buy straight from the shop: agree the price, payment and delivery with them. GemLog Marketplace doesn't take payments."} If a lab certificate is shown, check it with the lab before you pay.
            </p>
          </Section>
        </div>

        <div id="seller" className="mt-6 scroll-mt-4 rounded-2xl border border-paper-line p-5">
          <div className="flex items-center gap-4">
            <ShopLogo src={shop.logoUrl} size={56} fill={item.shop.by !== null} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-paper-muted">Sold by</p>
              <p className="text-lg font-bold leading-tight [overflow-wrap:anywhere]">{shop.name}</p>
              {item.shop.by && <p className="text-[15px] text-paper-muted [overflow-wrap:anywhere]">A {item.shop.by} brand</p>}
            </div>
            <Link href={shopHref} className={`${SECONDARY} shrink-0`}>View shop</Link>
          </div>
          {ordering && <p className="mt-3 text-[15px]"><RatingLine rating={item.rating} /></p>}
          <div className="mt-1 text-paper-blue empty:hidden"><CheckedSeller checks={shop.marketChecks} /></div>
        </div>
        {ordering && (
          <p className="mt-2 text-[15px]">
            <Link href={`/listing/${item.id}/report`} prefetch={false} className="inline-flex min-h-[44px] items-center text-paper-muted underline underline-offset-4 hover:no-underline">Something wrong? Report this piece</Link>
          </p>
        )}
      </div>
    </div>
  );
}
