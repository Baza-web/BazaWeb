import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard, ListingGrid } from "@/components/market/ListingCard";
import { MarketShell } from "@/components/market/MarketShell";
import { HEADING, SECONDARY } from "@/components/market/look";
import { isMarketplaceHost, listMarketplaceListings, marketplaceCategories, savedItemIds } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

export const metadata: Metadata = { title: "Kept aside", robots: { index: false } };

export default async function FavouritesPage() {
  if (!(await isMarketplaceHost())) notFound();
  const ids = await savedItemIds();
  // A piece that was sold or made private since simply isn't returned.
  const [found, stocked, viewer] = await Promise.all([ids.length ? listMarketplaceListings({ ids }) : [], marketplaceCategories(), viewerMoney()]);
  const listings = found.sort((a, b) => ids.indexOf(a.itemId) - ids.indexOf(b.itemId));
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <h1 className={HEADING}>Kept aside</h1>
        <p className="mb-6 mt-1 text-paper-muted">Remembered on this device only; the seller is not told. A piece that is sold or taken down leaves this list.</p>
        {listings.length === 0 ? (
          <div className="rounded-2xl border border-paper-line px-5 py-10">
            <p className="text-lg font-bold">Nothing here yet</p>
            <p className="mt-1 text-paper-muted">Tap “Keep aside” on a piece you like and it will wait for you here.</p>
            <Link href="/" className={`${SECONDARY} mt-5`}>Look around</Link>
          </div>
        ) : (
          <ListingGrid>
            {listings.map((l) => (
              <ListingCard key={l.itemId} listing={l} viewer={viewer} href={`/listing/${l.itemId}`} saved refreshOnSave />
            ))}
          </ListingGrid>
        )}
      </div>
    </MarketShell>
  );
}
