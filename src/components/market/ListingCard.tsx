import Link from "next/link";
import { GemlogMarkPlain } from "@/components/GemlogSign";
import { ShieldCheck } from "@/components/icons";
import { PublicPrice } from "@/components/PublicPrice";
import { PublicCertificateLine } from "@/components/certification/PublicCertificate";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { stonePaperRows } from "@/lib/gemDetails";
import { gemColour } from "@/lib/gemColour";
import { gemField, gemStyle } from "@/lib/gemField";
import { photoAt } from "@/lib/shopifyStones";
import type { MarketplaceListing } from "@/lib/storefront";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { LINER } from "./look";
import { SaveButton } from "./SaveButton";

/**
 * A piece in a grid: its photo on the stone's own colour, then the label.
 * "Keep aside" and the lab's verify link sit outside the card's own link: a
 * link inside a link can't be clicked reliably.
 */
export function ListingCard({
  listing,
  viewer,
  href,
  saved,
  showShop = true,
  refreshOnSave = false,
}: {
  listing: MarketplaceListing;
  viewer: ViewerMoney;
  href: string;
  /** Leave out where there is no page of kept pieces (a shop's own address). */
  saved?: boolean;
  showShop?: boolean;
  refreshOnSave?: boolean;
}) {
  return (
    <article className="relative flex flex-col" style={gemStyle(gemField(gemColour(listing)?.hue))}>
      <Link href={href} prefetch={false} className="group block flex-1 rounded-3xl outline-offset-4">
        <span className={`grid aspect-square place-items-center overflow-hidden rounded-3xl p-[7%] ${LINER}`}>
          {listing.image ? (
            // The photo lies on the colour as a print and is never tinted: the stone must look as the shop photographed it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoAt(listing.image, 700)} alt="" loading="lazy" decoding="async" className="h-full w-full rounded-2xl object-cover shadow-[0_18px_28px_rgba(0,0,0,.24)] transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
          ) : (
            <span className="flex flex-col items-center gap-3 text-center text-[15px] font-semibold">
              <GemlogMarkPlain size={64} />
              No photo yet
            </span>
          )}
        </span>
        <span className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="min-w-0 text-xl font-semibold leading-snug [overflow-wrap:anywhere] group-hover:underline">{listing.name}</h3>
          <span className="font-caslon text-[1.7rem] leading-none">{listing.price ? <PublicPrice price={listing.price} viewer={viewer} from={listing.from} /> : PRICE_ON_REQUEST}</span>
        </span>
        <span className="mt-3 block border-t border-paper-line">
          {stonePaperRows(listing).map((r) => (
            <span key={r.label} className="flex flex-wrap justify-between gap-x-3 border-b border-paper-line py-1.5 text-[15px] leading-tight">
              <span className="text-paper-muted">{r.label}</span>
              <span className={`ml-auto text-right font-semibold [overflow-wrap:anywhere] ${r.look ? "text-paper-red" : ""}`}>{r.value}</span>
            </span>
          ))}
        </span>
      </Link>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="min-w-0 text-[15px] leading-snug text-paper-muted [overflow-wrap:anywhere]">
          {showShop ? listing.business.name : `No. ${listing.sku}`}
          {showShop && listing.business.checked && (
            <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap font-semibold text-paper-blue">
              <ShieldCheck size={16} weight="fill" aria-hidden="true" />
              Checked seller
            </span>
          )}
        </p>
        {saved !== undefined && <SaveButton itemId={listing.itemId} name={listing.name} initial={saved} refresh={refreshOnSave} />}
      </div>
      {listing.certificates.map((certificate) => (
        <PublicCertificateLine key={certificate.certificateNumber} certificate={certificate} />
      ))}
    </article>
  );
}

export function ListingGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}
