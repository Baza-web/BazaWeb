import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { MarketResults } from "@/components/market/MarketResults";
import { MarketShell } from "@/components/market/MarketShell";
import { ShopLogo } from "@/components/market/ShopLogo";
import { WhatsappLogo } from "@/components/icons";
import { parseMarketQuery } from "@/lib/marketSearch";
import { buildShopWhatsAppLink, isMarketplaceHost, listMarketplaceListings, marketplaceCategories, marketplaceShops } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const load = cache(async (slug: string) => ((await isMarketplaceHost()) ? ((await marketplaceShops(slug))[0] ?? null) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await load((await params).slug);
  return shop ? { title: `${shop.name} on GemLog OS` } : { title: "Not found" };
}

export default async function MarketShopPage({ params, searchParams }: Props) {
  const shop = await load((await params).slug);
  if (!shop) notFound();
  const query = parseMarketQuery(await searchParams);
  const [listings, stocked, viewer] = await Promise.all([
    listMarketplaceListings({ businessId: shop.id, q: query.q, category: query.category }),
    marketplaceCategories(),
    viewerMoney(),
  ]);
  const whatsappLink = buildShopWhatsAppLink(shop.whatsappContactNumber, shop.name);
  return (
    <MarketShell stocked={stocked}>
      <div className="h-24 bg-brand-100 sm:h-32" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="-mt-10 mb-10 flex flex-wrap items-end gap-x-5 gap-y-3">
          <span className="rounded-2xl border-4 border-white"><ShopLogo src={shop.logoUrl} size={104} /></span>
          <div className="min-w-0 flex-1 basis-52">
            <h1 className="font-display text-3xl font-semibold [overflow-wrap:anywhere]">{shop.name}</h1>
            <p className="text-sm text-stone-600">{shop.pieces === 1 ? "1 piece" : `${shop.pieces} pieces`} on GemLog OS</p>
          </div>
          {whatsappLink && (
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-ink-900 px-6 text-sm font-semibold text-white hover:bg-ink-800">
              <WhatsappLogo size={20} aria-hidden="true" />
              Message this shop
            </a>
          )}
        </div>
        <MarketResults title="All pieces" base={`/shops/${shop.slug}`} query={query} listings={listings} viewer={viewer} showShop={false} />
      </div>
    </MarketShell>
  );
}
