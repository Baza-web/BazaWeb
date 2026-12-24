import Link from "next/link";
import { GemflowMark } from "@/components/GemflowLogo";
import { PublicPrice } from "@/components/PublicPrice";
import { PublicCertificateLine } from "@/components/certification/PublicCertificate";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import type { MarketplaceListing } from "@/lib/storefront";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { SaveButton } from "./SaveButton";

/** A piece in a grid. The heart and the lab's verify link sit outside the card's own link: a link inside a link can't be clicked reliably. */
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
  /** Leave out where there is no favourites page (a shop's own address). */
  saved?: boolean;
  showShop?: boolean;
  refreshOnSave?: boolean;
}) {
  return (
    <article className="group relative">
      <Link href={href} prefetch={false} className="block rounded-xl">
        <div className="aspect-square overflow-hidden rounded-xl bg-stone-100">
          {listing.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={listing.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
          ) : (
            <span className="flex h-full w-full items-center justify-center">
              <GemflowMark size={48} tone="light" />
            </span>
          )}
        </div>
        <h3 className="mt-2 line-clamp-2 text-sm text-ink-900 [overflow-wrap:anywhere] group-hover:underline">{listing.name}</h3>
        <div className="mt-0.5 text-base font-semibold text-ink-900">{listing.price ? <PublicPrice price={listing.price} viewer={viewer} /> : PRICE_ON_REQUEST}</div>
        {listing.stone && <p className="mt-0.5 text-xs text-stone-600 [overflow-wrap:anywhere]">{listing.stone}</p>}
        {showShop && <p className="mt-0.5 text-xs text-stone-600 [overflow-wrap:anywhere]">{listing.business.name}</p>}
      </Link>
      {listing.certificates.map((certificate) => (
        <PublicCertificateLine key={certificate.certificateNumber} certificate={certificate} />
      ))}
      {saved !== undefined && (
        <div className="absolute right-2 top-2">
          <SaveButton itemId={listing.itemId} name={listing.name} initial={saved} refresh={refreshOnSave} />
        </div>
      )}
    </article>
  );
}

export function ListingGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">{children}</div>;
}
