import Link from "next/link";
import { GemlogMarkPlain } from "@/components/GemlogSign";
import { ShieldCheck } from "@/components/icons";
import { PublicPrice } from "@/components/PublicPrice";
import { PublicCertificateLine } from "@/components/certification/PublicCertificate";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { stoneFacts } from "@/lib/gemDetails";
import { gemColour } from "@/lib/gemColour";
import { gemField, gemStyle } from "@/lib/gemField";
import { photoAt } from "@/lib/shopifyStones";
import type { MarketplaceListing } from "@/lib/storefront";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { LINER } from "./look";
import { SaveButton } from "./SaveButton";

/**
 * A piece in a grid: photo, name, price, then what a buyer asks first.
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
  const facts = stoneFacts(listing);
  return (
    <article className="relative flex min-w-0 flex-col" style={gemStyle(gemField(gemColour(listing)?.hue))}>
      <Link href={href} prefetch={false} className="group block flex-1 rounded-xl outline-offset-4">
        <span className={`grid aspect-square place-items-center overflow-hidden rounded-xl ${LINER}`}>
          {listing.image ? (
            // Never tinted or cut to a shape: the stone must look as the shop photographed it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoAt(listing.image, 700)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
          ) : (
            <span className="flex flex-col items-center gap-3 text-center text-[15px] font-semibold">
              <GemlogMarkPlain size={56} />
              No photo yet
            </span>
          )}
          {listing.spin && <span className="absolute left-2 top-2 rounded-md bg-ink-950/80 px-2 py-1 text-[13px] font-semibold leading-none text-white"><span className="sr-only">Has a </span>360<span aria-hidden="true">°</span><span className="sr-only"> view</span></span>}
        </span>
        <h3 className="mt-3 line-clamp-2 text-[15px] font-medium leading-snug [overflow-wrap:anywhere] group-hover:underline sm:text-base">{listing.name}</h3>
        <span className="mt-1 block text-lg font-semibold leading-tight sm:text-xl">{listing.price ? <PublicPrice price={listing.price} viewer={viewer} from={listing.from} /> : PRICE_ON_REQUEST}</span>
        {facts.length > 0 && (
          <ul className="mt-1.5 flex flex-wrap gap-x-1.5 text-[14px] leading-snug text-paper-muted">
            {facts.map((f, i) => (
              <li key={f.text} className="[overflow-wrap:anywhere]">
                <span className={f.look ? "text-paper-red" : ""}>{f.text}</span>
                {i < facts.length - 1 && <span aria-hidden="true">,</span>}
              </li>
            ))}
          </ul>
        )}
      </Link>
      <p className="mt-1.5 text-[14px] leading-snug text-paper-muted [overflow-wrap:anywhere]">
        {showShop ? listing.business.name : `No. ${listing.sku}`}
        {showShop && listing.business.checked && (
          <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap font-semibold text-paper-blue">
            <ShieldCheck size={16} weight="fill" aria-hidden="true" />
            Checked seller
          </span>
        )}
      </p>
      {saved !== undefined && <SaveButton itemId={listing.itemId} name={listing.name} initial={saved} refresh={refreshOnSave} />}
      {listing.certificates.map((certificate) => (
        <PublicCertificateLine key={certificate.certificateNumber} certificate={certificate} />
      ))}
    </article>
  );
}

/** Two in a row on a phone, four from a tablet on. */
export function ListingGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3.5 gap-y-8 md:grid-cols-4 lg:gap-x-5 lg:gap-y-10">{children}</div>;
}
