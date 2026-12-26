import type { Metadata } from "next";
import { cache } from "react";
import { ListingCard, ListingGrid } from "@/components/market/ListingCard";
import { ShopLogo } from "@/components/market/ShopLogo";
import { MARKET_PAGE } from "@/components/market/look";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { listMarketplaceListings, resolveStorefrontBusiness } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

const load = cache(resolveStorefrontBusiness);

export async function generateMetadata(): Promise<Metadata> {
  const business = await load();
  return business ? { title: business.name, description: `The collection of ${business.name}.` } : { title: "Shop not available" };
}

/** One shop on its own address: the marketplace's cards, without the marketplace around them. */
export default async function StorefrontPage() {
  const business = await load();

  if (!business) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="text-lg font-semibold text-ink-900">This storefront isn&apos;t available</h1>
        <p className="mt-2 text-sm text-stone-600">It may not be set up yet, or this link is incorrect.</p>
      </main>
    );
  }

  const [listings, viewer] = await Promise.all([listMarketplaceListings({ businessId: business.id }), viewerMoney()]);

  return (
    <div className={MARKET_PAGE}>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <header className="flex min-w-0 items-center gap-4">
            <ShopLogo src={business.logoUrl} size={72} />
            <div className="min-w-0">
              <h1 className="font-gem text-3xl leading-tight [overflow-wrap:anywhere] sm:text-5xl">{business.name}</h1>
              <p className="text-paper-muted">Browse our collection</p>
            </div>
          </header>
          {viewer.rates && <ViewerCurrencySwitch current={viewer.currency} />}
        </div>
        {listings.length === 0 ? (
          <p className="rounded-2xl border border-paper-line px-4 py-12 text-center text-paper-muted">Nothing here right now. Please check back soon.</p>
        ) : (
          <ListingGrid>
            {listings.map((l) => (
              <ListingCard key={l.itemId} listing={l} viewer={viewer} href={`/shop/${encodeURIComponent(l.sku)}`} showShop={false} />
            ))}
          </ListingGrid>
        )}
      </main>
    </div>
  );
}
