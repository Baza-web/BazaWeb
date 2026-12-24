import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { MarketResults } from "@/components/market/MarketResults";
import { MarketShell } from "@/components/market/MarketShell";
import { ShopLogo } from "@/components/market/ShopLogo";
import { SECONDARY } from "@/components/market/look";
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
      <div className="bg-paper-blue text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-4 px-4 py-7 sm:px-6">
          <span className="border-4 border-white"><ShopLogo src={shop.logoUrl} size={88} /></span>
          <div className="min-w-0 flex-1 basis-52">
            <h1 className="text-3xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-4xl">{shop.name}</h1>
            <p className="mt-1 text-[15px] text-[#dbe6f7]">{shop.pieces === 1 ? "1 piece" : `${shop.pieces} pieces`} on GemLog OS</p>
          </div>
          {whatsappLink && (
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
              <WhatsappLogo size={20} aria-hidden="true" />
              Message this shop
            </a>
          )}
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
        <MarketResults title="All pieces" base={`/shops/${shop.slug}`} query={query} listings={listings} viewer={viewer} showShop={false} />
      </div>
    </MarketShell>
  );
}
