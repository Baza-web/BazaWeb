import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ListingDetail } from "@/components/market/ListingDetail";
import { MARKET_PAGE } from "@/components/market/look";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { ArrowLeft } from "@/components/icons";
import { publicItem, resolveStorefrontBusiness } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

type Props = { params: Promise<{ sku: string }> };

/** This shop's own pieces only, and never one that isn't public: the SKU alone decides nothing. */
const load = cache(async (sku: string) => {
  const business = await resolveStorefrontBusiness();
  const item = business && (await publicItem({ businessId: business.id, sku }));
  return item ? { business, item } : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load((await params).sku);
  if (!found) return { title: "Not found" };
  const { business, item } = found;
  const title = `${item.name} · ${business.name}`;
  const description = item.onlineDescription?.slice(0, 160) || `Sold by ${business.name}.`;
  // The picture shown when the address is pasted into WhatsApp.
  const images = item.images.slice(0, 1);
  return { metadataBase: new URL(`https://${(await headers()).get("host") ?? "localhost"}`), title, description, openGraph: { title, description, images } };
}

export default async function StorefrontItemPage({ params }: Props) {
  const found = await load((await params).sku);
  if (!found) notFound();
  const { business, item } = found;
  const viewer = await viewerMoney();

  return (
    <div className={MARKET_PAGE}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link href="/shop" className="flex min-h-[44px] items-center gap-1.5 text-[15px] text-paper-muted hover:text-paper-ink hover:underline">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to {business.name}
          </Link>
          {item.price && viewer.rates && <ViewerCurrencySwitch current={viewer.currency} />}
        </div>
        <ListingDetail item={item} viewer={viewer} shopHref="/shop" />
      </main>
    </div>
  );
}
