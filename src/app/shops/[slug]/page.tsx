import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { cache } from "react";
import { MadeForYou } from "@/components/market/MadeForYou";
import { MarketResults } from "@/components/market/MarketResults";
import { MarketShell } from "@/components/market/MarketShell";
import { PolicySection } from "@/components/market/Policies";
import { ShopLogo } from "@/components/market/ShopLogo";
import { CheckedSeller, RatingLine, ReviewList } from "@/components/market/Trust";
import { HEADING, ON_GEM, SECONDARY, TITLE } from "@/components/market/look";
import { WhatsappLogo } from "@/components/icons";
import { houseShop } from "@/lib/houseShops";
import { parseMarketQuery } from "@/lib/marketSearch";
import { shopReviews } from "@/lib/marketTrust";
import { buildShopWhatsAppLink, isMarketplaceHost, listMarketplaceListings, marketplaceCategories, marketplaceShops } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const load = cache(async (slug: string) => ((await isMarketplaceHost()) ? ((await marketplaceShops({ slug }))[0] ?? null) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await load((await params).slug);
  return shop ? { title: `${shop.name} on GemLog Marketplace` } : { title: "Not found" };
}

export default async function MarketShopPage({ params, searchParams }: Props) {
  const shop = await load((await params).slug);
  if (!shop) notFound();
  const asked = await searchParams;
  const query = parseMarketQuery(asked);
  const [listings, stocked, viewer, reviews, others] = await Promise.all([
    listMarketplaceListings({ shop: { businessId: shop.id, brandId: shop.brandId }, q: query.q, category: query.category }),
    marketplaceCategories(),
    viewerMoney(),
    shopReviews(shop.id),
    // The other shops of the same business.
    marketplaceShops({ businessId: shop.id }).then((all) => all.filter((s) => s.slug !== shop.slug)),
  ]);
  const house = houseShop(shop.id, shop.name);
  const whatsappLink = buildShopWhatsAppLink(shop.whatsappContactNumber, shop.name);
  return (
    <MarketShell stocked={stocked} gem={house ? { field: house.colour, ink: "#0b1018" } : undefined}>
      {house && (
        <picture className="mx-auto block max-w-7xl md:px-6 md:pt-6">
          <source media="(min-width: 768px)" srcSet={house.computer} width={2400} height={800} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={house.phone} width={1080} height={720} alt={`${shop.name}'s logo beside ${house.beside}.`} fetchPriority="high" className="h-auto w-full md:rounded-2xl" />
        </picture>
      )}
      <div className={`border-b border-paper-line ${house ? "" : "gem-glow"}`}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-start gap-x-5 gap-y-4 px-4 py-10 sm:px-6 sm:py-12">
          {!house && <ShopLogo src={shop.logoUrl} size={96} fill={shop.by !== null} />}
          <div className="min-w-0 flex-1 basis-52">
            <h1 className={`${TITLE} [overflow-wrap:anywhere]`}>{shop.name}</h1>
            {house?.line && <p className="mt-2 text-xl font-medium text-gem sm:text-2xl">{house.line}</p>}
            <p className="mt-1 text-[17px]">{shop.by && <>A {shop.by} brand. </>}{shop.pieces === 1 ? "1 piece" : `${shop.pieces} pieces`} on GemLog Marketplace</p>
            {shop.about && <p className="mt-3 max-w-2xl whitespace-pre-line text-[17px] leading-relaxed [overflow-wrap:anywhere]">{shop.about}</p>}
            <p className="mt-1 text-[15px]">{shop.rating ? <a href="#reviews" className="inline-flex min-h-[44px] items-center underline underline-offset-4 hover:no-underline"><RatingLine rating={shop.rating} /></a> : "No reviews yet"}<a href="#policies" className="ml-5 inline-flex min-h-[44px] items-center underline underline-offset-4 hover:no-underline">Shop policies</a></p>
            <CheckedSeller checks={shop.marketChecks} />
          </div>
          {whatsappLink && (
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className={ON_GEM}>
              <WhatsappLogo size={20} aria-hidden="true" />
              Message this shop
            </a>
          )}
        </div>
      </div>
      {house?.personal && shop.whatsappContactNumber && <MadeForYou asked={[asked.name].flat()[0] ?? ""} base={`/shops/${shop.slug}`} whatsappNumber={shop.whatsappContactNumber} shopName={shop.name} />}
      <div className="mx-auto max-w-7xl px-4 pt-9 sm:px-6">
        {others.length > 0 && (
          <nav aria-label="Shops of the same business" className="mb-9 flex flex-wrap items-center gap-3">
            <span className="text-[15px] text-paper-muted">More from {shop.by ?? shop.name}</span>
            {others.map((s) => (
              <Link key={s.slug} href={`/shops/${s.slug}`} prefetch={false} className={SECONDARY}>{s.name}</Link>
            ))}
          </nav>
        )}
        {shop.pieces > 0 && <MarketResults title={house?.pieces ?? "All pieces"} base={`/shops/${shop.slug}`} query={query} listings={listings} viewer={viewer} showShop={false} />}
        {reviews.length > 0 && (
          <section id="reviews" className="mt-16 scroll-mt-4">
            <h2 className={`${HEADING} border-b border-paper-ink pb-3`}>What buyers say{shop.by && ` about ${shop.by}`}</h2>
            <ReviewList reviews={reviews} shopName={shop.by ?? shop.name} muted="text-paper-muted" />
            {shop.rating && shop.rating.count > reviews.length && <p className="text-[15px] text-paper-muted">The newest {reviews.length} of {shop.rating.count}.</p>}
          </section>
        )}
        <PolicySection policies={shop.policies} />
      </div>
    </MarketShell>
  );
}
