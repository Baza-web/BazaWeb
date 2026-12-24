import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard, ListingGrid } from "@/components/market/ListingCard";
import { MarketShell } from "@/components/market/MarketShell";
import { Heart } from "@/components/icons";
import { isMarketplaceHost, listMarketplaceListings, marketplaceCategories, savedItemIds } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

export const metadata: Metadata = { title: "Your favourites", robots: { index: false } };

export default async function FavouritesPage() {
  if (!(await isMarketplaceHost())) notFound();
  const ids = await savedItemIds();
  // A piece that was sold or made private since simply isn't returned.
  const [found, stocked, viewer] = await Promise.all([ids.length ? listMarketplaceListings({ ids }) : [], marketplaceCategories(), viewerMoney()]);
  const listings = found.sort((a, b) => ids.indexOf(a.itemId) - ids.indexOf(b.itemId));
  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <h1 className="font-display text-3xl font-semibold">Your favourites</h1>
        <p className="mb-6 mt-1 text-sm text-stone-600">Kept on this device only. A piece that is sold or taken down leaves this list.</p>
        {listings.length === 0 ? (
          <div className="rounded-2xl bg-stone-50 px-5 py-12 text-center">
            <Heart size={36} className="mx-auto text-brand-700" aria-hidden="true" />
            <p className="mt-3 font-semibold">Nothing here yet</p>
            <p className="mt-1 text-sm text-stone-600">Tap the heart on a piece you like and it will wait for you here.</p>
            <Link href="/" className="mt-5 inline-flex min-h-[44px] items-center rounded-full border border-ink-900 px-6 text-sm font-semibold hover:bg-stone-100">Look around</Link>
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
