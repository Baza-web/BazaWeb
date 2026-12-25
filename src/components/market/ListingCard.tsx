import Link from "next/link";
import { GemflowMark } from "@/components/GemflowLogo";
import { ShieldCheck } from "@/components/icons";
import { PublicPrice } from "@/components/PublicPrice";
import { PublicCertificateLine } from "@/components/certification/PublicCertificate";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { stonePaperRows } from "@/lib/gemDetails";
import { photoAt } from "@/lib/shopifyStones";
import type { MarketplaceListing } from "@/lib/storefront";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { LINER } from "./look";
import { SaveButton } from "./SaveButton";

/**
 * A piece in a grid, as a stone paper: the written label on the left, the piece
 * on the blue inside. "Keep aside" and the lab's verify link sit outside the
 * card's own link: a link inside a link can't be clicked reliably.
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
    <article className="flex flex-col border border-paper-ink bg-white">
      <Link href={href} prefetch={false} className="group grid flex-1 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] outline-offset-[-3px]">
        <span className="flex min-w-0 flex-col p-3 sm:p-3.5">
          <span className="font-label text-[13px] text-paper-muted [overflow-wrap:anywhere]">No. {listing.sku}</span>
          <h3 className="mb-2 mt-1 text-lg font-bold leading-[1.15] [overflow-wrap:anywhere] group-hover:underline">{listing.name}</h3>
          {stonePaperRows(listing).map((r) => (
            <span key={r.label} className="flex flex-wrap justify-between gap-x-2 border-t border-paper-line py-1 font-label text-[14px] leading-tight">
              <span className="text-paper-muted">{r.label}</span>
              <span className={`ml-auto text-right font-bold [overflow-wrap:anywhere] ${r.look ? "text-paper-red" : ""}`}>{r.value}</span>
            </span>
          ))}
        </span>
        <span className={`flex min-h-[13rem] items-center justify-center border-l border-paper-ink p-2 ${LINER}`}>
          {listing.image ? (
            // A photo lies on the paper as a print: laid under the blue, it would change the stone's colour.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoAt(listing.image, 500)} alt="" loading="lazy" decoding="async" className="aspect-square w-full border-4 border-white object-cover shadow-[0_8px_14px_rgba(20,33,61,.32)] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none" />
          ) : (
            <span className="flex flex-col items-center gap-2 text-center text-[13px] font-semibold">
              <GemflowMark size={44} tone="light" />
              No photo yet
            </span>
          )}
        </span>
      </Link>
      <div className={`grid border-t border-paper-ink ${saved === undefined ? "" : "grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"}`}>
        <div className="min-w-0 px-3 py-2 sm:px-3.5">
          <div className="text-lg font-bold leading-tight">{listing.price ? <PublicPrice price={listing.price} viewer={viewer} from={listing.from} /> : PRICE_ON_REQUEST}</div>
          {showShop && <p className="mt-0.5 text-[13px] text-paper-muted [overflow-wrap:anywhere]">{listing.business.name}{listing.business.checked && <span className="ml-1.5 inline-flex items-center gap-1 whitespace-nowrap font-semibold text-paper-blue"><ShieldCheck size={14} weight="fill" aria-hidden="true" />Checked seller</span>}</p>}
        </div>
        {saved !== undefined && (
          <div className="flex border-l border-paper-ink">
            <SaveButton itemId={listing.itemId} name={listing.name} initial={saved} refresh={refreshOnSave} />
          </div>
        )}
      </div>
      {listing.certificates.map((certificate) => (
        <PublicCertificateLine key={certificate.certificateNumber} certificate={certificate} />
      ))}
    </article>
  );
}

export function ListingGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2 md:gap-5 xl:grid-cols-3">{children}</div>;
}
