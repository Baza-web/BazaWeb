import Link from "next/link";
import { GemflowMark } from "@/components/GemflowLogo";
import { PublicPrice } from "@/components/PublicPrice";
import { PublicCertificateList } from "@/components/certification/PublicCertificate";
import { CaretDown, WhatsappLogo } from "@/components/icons";
import { SELLER_STATED, gemDetailRows } from "@/lib/gemDetails";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { buildWhatsAppLink, type PublicItem } from "@/lib/storefront";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { PhotoGallery } from "./PhotoGallery";
import { SaveButton } from "./SaveButton";
import { ShopLogo } from "./ShopLogo";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details open className="group border-t border-stone-200">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <CaretDown size={18} aria-hidden="true" className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

/** One piece, the same on the marketplace and on a shop's own address. `saved` is only passed where there is a favourites page. */
export function ListingDetail({ item, viewer, shopHref, saved, seenOn }: { item: PublicItem; viewer: ViewerMoney; shopHref: string; saved?: boolean; seenOn?: string }) {
  const shop = item.business;
  const whatsappLink = buildWhatsAppLink(shop.whatsappContactNumber, item.name, item.sku, seenOn);
  const stated = gemDetailRows(item);
  const rows = [
    { label: "Metal", value: [item.metalType, item.metalPurity].filter(Boolean).join(" ") },
    { label: "Weight", value: item.grossWeightG ? `${item.grossWeightG} g` : null },
    { label: "Gemstone", value: item.gemstoneType },
    { label: "Carat weight", value: item.caratWeight },
    { label: "Clarity", value: item.clarity },
    { label: "Shape / cut", value: item.cut },
    ...stated,
    { label: "Certification", value: item.certification },
  ].filter((r) => r.value);

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12">
      <div className="min-w-0">
        {item.images.length > 0 ? (
          <PhotoGallery images={item.images} name={item.name} />
        ) : (
          <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-stone-100">
            <GemflowMark size={96} tone="light" />
          </div>
        )}
      </div>

      <div className="min-w-0">
        <div className="text-2xl font-semibold">{item.price ? <PublicPrice price={item.price} viewer={viewer} /> : PRICE_ON_REQUEST}</div>
        <h1 className="mt-2 text-lg leading-snug [overflow-wrap:anywhere] sm:text-xl">{item.name}</h1>
        <p className="mt-1 text-sm">
          <Link href={shopHref} className="inline-flex min-h-[44px] items-center font-medium underline underline-offset-4 hover:no-underline">{shop.name}</Link>
          {item.quantity === 1 && <span className="ml-3 text-stone-600">Only 1 available</span>}
        </p>

        <div className="mt-3 space-y-1">
          {whatsappLink ? (
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-ink-900 px-6 text-sm font-semibold text-white hover:bg-ink-800">
              <WhatsappLogo size={20} aria-hidden="true" />
              Message the seller on WhatsApp
            </a>
          ) : (
            <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700">This shop hasn&apos;t added a contact number yet.</p>
          )}
          {saved !== undefined && <SaveButton itemId={item.id} name={item.name} initial={saved} wide />}
        </div>

        <PublicCertificateList certificates={item.certificates} />

        <div className="mt-5 border-b border-stone-200">
          {rows.length > 0 && (
            <Section title="Item details">
              <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
                {rows.map((r) => (
                  <div key={r.label} className="contents">
                    <dt className="text-stone-600">{r.label}</dt>
                    <dd className="font-medium [overflow-wrap:anywhere]">{r.value}</dd>
                  </div>
                ))}
              </dl>
              {stated.some((r) => r.value) && <p className="mt-3 text-sm text-stone-600">{SELLER_STATED}</p>}
            </Section>
          )}
          {item.onlineDescription && (
            <Section title="About this piece">
              <p className="whitespace-pre-line text-sm leading-relaxed text-stone-800 [overflow-wrap:anywhere]">{item.onlineDescription}</p>
            </Section>
          )}
          <Section title="How buying works">
            <p className="text-sm leading-relaxed text-stone-800">
              You buy straight from the shop: agree the price, payment and delivery with them. GemLog OS doesn&apos;t take payments. If a lab certificate is shown, check it with the lab before you pay.
            </p>
          </Section>
        </div>

        <div className="mt-6 flex items-center gap-4 rounded-2xl border border-stone-200 p-4">
          <ShopLogo src={shop.logoUrl} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-stone-600">Sold by</p>
            <p className="font-semibold [overflow-wrap:anywhere]">{shop.name}</p>
          </div>
          <Link href={shopHref} className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-ink-900 px-5 text-sm font-semibold hover:bg-stone-100">View shop</Link>
        </div>
      </div>
    </div>
  );
}
