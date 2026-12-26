import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ListingCard, ListingGrid } from "@/components/market/ListingCard";
import { ListingDetail } from "@/components/market/ListingDetail";
import { MarketShell } from "@/components/market/MarketShell";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { CaretRight } from "@/components/icons";
import { gemColour } from "@/lib/gemColour";
import { gemField } from "@/lib/gemField";
import { MARKET_CATEGORIES } from "@/lib/marketSearch";
import { isMarketplaceHost, listMarketplaceListings, marketplaceCategories, publicItem, savedItemIds, type MarketplaceListing } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";
import { HEADING } from "@/components/market/look";

type Props = { params: Promise<{ id: string }> };

/** Only on the marketplace's own address, and only a piece its owner made public. */
const load = cache(async (id: string) => ((await isMarketplaceHost()) ? publicItem({ id }) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await load((await params).id);
  if (!item) return { title: "Not found" };
  const title = `${item.name} · ${item.business.name}`;
  const description = item.onlineDescription?.slice(0, 160) || `Sold by ${item.business.name} on GemLog Marketplace.`;
  // The picture shown when the address is pasted into WhatsApp.
  const images = item.images.slice(0, 1);
  return { metadataBase: new URL(`https://${(await headers()).get("host") ?? "localhost"}`), title, description, openGraph: { title, description, images } };
}

export default async function ListingPage({ params }: Props) {
  const item = await load((await params).id);
  if (!item) notFound();
  const shop = { businessId: item.businessId, brandId: item.shop.brandId };
  const category = MARKET_CATEGORIES.find((c) => c.category === item.category) ?? null;
  const [stocked, viewer, saved, fromShop, similar] = await Promise.all([
    marketplaceCategories(),
    viewerMoney(),
    savedItemIds(),
    listMarketplaceListings({ shop, notId: item.id, take: 4 }),
    listMarketplaceListings({ category, notShop: shop, take: 4 }),
  ]);
  const row = (title: string, listings: MarketplaceListing[], showShop: boolean) =>
    listings.length > 0 && (
      <section className="mt-20">
        <h2 className={`mb-7 ${HEADING}`}>{title}</h2>
        <ListingGrid>
          {listings.map((l) => (
            <ListingCard key={l.itemId} listing={l} viewer={viewer} href={`/listing/${l.itemId}`} saved={saved.includes(l.itemId)} showShop={showShop} />
          ))}
        </ListingGrid>
      </section>
    );

  return (
    <MarketShell stocked={stocked} gem={gemField(gemColour(item)?.hue)}>
      <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
          <nav aria-label="Where you are" className="flex items-center gap-1 text-[15px] text-paper-muted">
            <Link href="/" className="inline-flex min-h-[44px] items-center hover:underline">Marketplace</Link>
            {category && (
              <>
                <CaretRight size={12} aria-hidden="true" />
                <Link href={`/?category=${category.slug}`} className="inline-flex min-h-[44px] items-center hover:underline">{category.label}</Link>
              </>
            )}
          </nav>
          {item.price && viewer.rates && <ViewerCurrencySwitch current={viewer.currency} />}
        </div>
        <ListingDetail item={item} viewer={viewer} shopHref={`/shops/${item.business.slug}`} saved={saved.includes(item.id)} seenOn="GemLog Marketplace" ordering />
        {row(`More from ${item.business.name}`, fromShop, false)}
        {row("From other shops", similar, true)}
      </div>
    </MarketShell>
  );
}
