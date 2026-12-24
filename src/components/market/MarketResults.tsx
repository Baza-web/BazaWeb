import Link from "next/link";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { arrangeListings, marketHref, type MarketQuery } from "@/lib/marketSearch";
import { savedItemIds, type MarketplaceListing } from "@/lib/storefront";
import { amountInViewerCurrency, type ViewerMoney } from "@/lib/viewerCurrency";
import { ListingCard, ListingGrid } from "./ListingCard";
import { MarketFilters } from "./MarketFilters";

const PER_PAGE = 40;

/** The heading, filters, grid and pages of any list of public pieces. */
export async function MarketResults({
  title,
  as: Heading = "h2",
  base,
  query,
  listings,
  viewer,
  showShop = true,
}: {
  title: string;
  as?: "h1" | "h2";
  base: string;
  query: MarketQuery;
  listings: MarketplaceListing[];
  viewer: ViewerMoney;
  showShop?: boolean;
}) {
  const saved = new Set(await savedItemIds());
  const found = arrangeListings(listings, query, (price) => amountInViewerCurrency(price, viewer));
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const page = Math.min(query.page, pages);
  const step = "inline-flex min-h-[44px] items-center rounded-full border border-ink-900 px-5 text-sm font-semibold hover:bg-stone-100";
  return (
    <section aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Heading className="font-display text-2xl font-semibold sm:text-3xl [overflow-wrap:anywhere]">{title}</Heading>
        <p className="text-sm text-stone-600">{found.length === 1 ? "1 piece" : `${found.length.toLocaleString("en-US")} pieces`}</p>
      </div>
      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-3">
        <MarketFilters base={base} query={query} currency={viewer.currency} />
        <ViewerCurrencySwitch current={viewer.currency} />
      </div>
      {found.length === 0 ? (
        <div className="rounded-2xl bg-stone-50 px-5 py-12 text-center">
          <p className="font-semibold">No pieces match that yet.</p>
          <p className="mt-1 text-sm text-stone-600">Try fewer words, a wider price range, or take a filter off.</p>
          <Link href={base} className={`${step} mt-5`}>See everything</Link>
        </div>
      ) : (
        <ListingGrid>
          {found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((listing) => (
            <ListingCard key={listing.itemId} listing={listing} viewer={viewer} href={`/listing/${listing.itemId}`} saved={saved.has(listing.itemId)} showShop={showShop} />
          ))}
        </ListingGrid>
      )}
      {pages > 1 && (
        <nav aria-label="More pages" className="mt-10 flex items-center justify-center gap-4 text-sm">
          {page > 1 && <Link href={marketHref(base, query, { page: page - 1 })} className={step}>Previous</Link>}
          <span>Page {page} of {pages}</span>
          {page < pages && <Link href={marketHref(base, query, { page: page + 1 })} className={step}>Next</Link>}
        </nav>
      )}
    </section>
  );
}
