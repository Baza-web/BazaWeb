import Link from "next/link";
import { mixShops } from "@/lib/brandShops";
import { houseShop } from "@/lib/houseShops";
import { photoAt } from "@/lib/shopifyStones";
import { colourLabel, hueLabel } from "@/lib/gemColour";
import { MARKET_CATEGORIES, arrangeListings, isSearching, type MarketQuery } from "@/lib/marketSearch";
import { isCheckedSeller } from "@/lib/marketTrustRules";
import { listMarketplaceListings, marketplaceCategories, marketplaceShops, savedItemIds, type MarketplaceListing } from "@/lib/storefront";
import { amountInViewerCurrency, viewerMoney } from "@/lib/viewerCurrency";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { ColourChart } from "./ColourChart";
import { ListingCard, ListingGrid } from "./ListingCard";
import { MarketResults } from "./MarketResults";
import { MarketShell } from "./MarketShell";
import { ShopLogo } from "./ShopLogo";
import { SHOWPIECES } from "./showpieces";
import { RatingLine } from "./Trust";
import { DAYLIGHT, HEADING, LINER, PRIMARY, SECONDARY } from "./look";

/** Full rows in two columns and in four, so none stands alone. */
const fullRows = (pieces: number, most: number) => (pieces >= most ? most : pieces >= 4 ? pieces - (pieces % 4) : pieces);
const count = (n: number) => (n === 1 ? "1 piece" : `${n.toLocaleString("en-US")} pieces`);

/** The stones somebody has for sale today, the most common first. The pictures only name the stone: they are never a piece for sale. */
function stonesOf(listings: MarketplaceListing[]) {
  const texts = listings.map((l) => `${l.name} ${l.gemstoneType ?? ""}`.toLowerCase());
  return SHOWPIECES.map((s) => ({ key: s.key, name: s.name, pieces: texts.filter((t) => s.name.toLowerCase().split(" ").every((w) => t.includes(w))).length }))
    .filter((s) => s.pieces > 0)
    .sort((a, b) => b.pieces - a.pieces);
}

function titleOf(q: MarketQuery): string {
  if (q.q) return `Results for “${q.q}”${q.category ? ` in ${q.category.label}` : ""}`;
  if (q.colour) return `${colourLabel(q.colour)} and its neighbours`;
  return q.category?.label ?? (q.weight || q.untreated || q.certified || q.min || q.max ? "What matches" : "Everything");
}

/**
 * The marketplace's front page (src/middleware.ts says at which address): what
 * is for sale and who sells it, nothing else. With a search, colour or filter
 * in the address it is the results page instead.
 */
export async function MarketHome({ query }: { query: MarketQuery }) {
  const searching = isSearching(query);
  const [listings, stocked, viewer, shops, saved] = await Promise.all([
    listMarketplaceListings({ q: query.q, category: query.category }),
    marketplaceCategories(),
    viewerMoney(),
    searching ? [] : marketplaceShops(),
    savedItemIds(),
  ]);

  if (searching) {
    // The chart keeps showing the other colours this search could have.
    const anyColour = query.colour ? arrangeListings(listings, { ...query, colour: null }, (price) => amountInViewerCurrency(price, viewer)) : [];
    return (
      <MarketShell q={query.q} category={query.category} stocked={stocked}>
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:pt-8">
          {query.colour && (
            <section aria-label={`Colours near ${hueLabel(query.colour.hue)}`} className="mb-10">
              <ColourChart listings={anyColour} query={query} chosen={query.colour} />
            </section>
          )}
          <MarketResults as="h1" title={titleOf(query)} base="/" query={query} listings={listings} viewer={viewer} />
        </div>
      </MarketShell>
    );
  }

  if (listings.length === 0) {
    return (
      <MarketShell stocked={stocked}>
        <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
          <h1 className={HEADING}>The first shops are filling their shelves</h1>
          <p className="mt-3 max-w-xl text-lg leading-relaxed text-paper-muted">Nothing is for sale yet. Please look in again soon.</p>
          <Link href="/open-shop" className={`${SECONDARY} mt-6`}>Open a shop</Link>
        </div>
      </MarketShell>
    );
  }

  const gems = listings.filter((l) => l.category === "LOOSE_STONE");
  const jewellery = listings.filter((l) => l.category !== "LOOSE_STONE");
  const stones = stonesOf(gems);
  const Shelf = ({ pieces }: { pieces: MarketplaceListing[] }) => (
    <ListingGrid>
      {pieces.map((l) => (
        <ListingCard key={l.itemId} listing={l} viewer={viewer} href={`/listing/${l.itemId}`} saved={saved.includes(l.itemId)} />
      ))}
    </ListingGrid>
  );
  const kinds = MARKET_CATEGORIES.filter((c) => c.slug !== "gemstones" && c.slug !== "other" && jewellery.some((l) => l.category === c.category));
  // Jewellery alone is a marketplace too: its first shelf is whatever there is.
  const first = gems.length > 0 ? gems : jewellery;

  return (
    <MarketShell stocked={stocked}>
      <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:pt-7">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className={HEADING}>{gems.length > 0 ? "Gemstones for sale" : "Jewellery for sale"}</h1>
          {viewer.rates && <ViewerCurrencySwitch current={viewer.currency} />}
        </div>
        {stones.length > 1 && (
          <nav aria-label="Stones" className="-mx-4 mt-4 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden">
            <ul className="flex gap-2.5">
              {stones.map((s) => (
                <li key={s.key} className="shrink-0">
                  <Link href={`/?q=${encodeURIComponent(s.name.toLowerCase())}`} className="flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-full border border-paper-line py-1 pl-1.5 pr-4 text-[15px] font-medium hover:border-gem hover:bg-paper-pale">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/market/gem/${s.key}-s.webp`} alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
      <section aria-label="Newest pieces" className="mx-auto mt-5 max-w-7xl px-4 sm:px-6 lg:mt-6">
        <Shelf pieces={mixShops(first, fullRows(first.length, 12))} />
        <Link href={gems.length > 0 ? "/?category=gemstones" : "/?all=1"} className={`${PRIMARY} mt-8 w-full sm:w-auto`}>See all {count(first.length)}</Link>
      </section>

      {shops.length > 0 && (
        <section id="shops" className="mx-auto mt-14 max-w-7xl scroll-mt-4 px-4 sm:px-6 lg:mt-20">
          <h2 className={`${HEADING} mb-5`}>Shops</h2>
          <ul className={`grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-5 ${[3, 5, 6, 9].includes(shops.length) ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
            {shops.map((shop) => {
              const house = houseShop(shop.id, shop.name);
              const cover = house?.phone;
              return (
                <li key={shop.slug}>
                  <Link href={`/shops/${shop.slug}`} prefetch={false} className="group block">
                    <span className={`relative block aspect-[3/2] overflow-hidden rounded-xl ${LINER}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {(cover || shop.photo) && <img src={cover ?? photoAt(shop.photo!, 800)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none" />}
                      {!cover && <span className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3"><ShopLogo src={shop.logoUrl} size={44} fill={shop.by !== null} /></span>}
                    </span>
                    <span className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4">
                      <span className="min-w-0 text-[17px] font-semibold leading-tight underline-offset-4 [overflow-wrap:anywhere] group-hover:underline sm:text-xl">{shop.name}</span>
                      <span className="shrink-0 text-[15px] text-paper-muted">{count(shop.pieces)}</span>
                    </span>
                    {house?.line && <span className="mt-1 block text-[15px] leading-snug">{house.line}</span>}
                    {(shop.by || shop.rating || isCheckedSeller(shop.marketChecks)) && (
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 text-[15px] text-paper-muted">
                        {shop.by && <span className="[overflow-wrap:anywhere]">A {shop.by} brand</span>}
                        {isCheckedSeller(shop.marketChecks) && <span className="font-semibold text-paper-blue">Checked seller</span>}
                        {shop.rating && <RatingLine rating={shop.rating} />}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {gems.length > 0 && jewellery.length > 0 && (
        <section aria-labelledby="jewellery" className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:mt-20">
          <h2 id="jewellery" className={`${HEADING} mb-5`}>Jewellery</h2>
          {kinds.length > 1 && (
            <nav aria-label="Kinds of jewellery" className="-mx-4 mb-7 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
              <ul className="flex gap-3 sm:gap-4">
                {kinds.map((c) => (
                  <li key={c.slug} className="w-[7.25rem] shrink-0 sm:w-40">
                    <Link href={`/?category=${c.slug}`} className="group block text-center text-[15px] font-medium underline-offset-4 hover:underline">
                      {/* A drawing that names the kind, never a piece for sale. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/market/kinds/${c.slug}.webp`} alt="" width={480} height={480} loading="lazy" className="mb-2 aspect-square w-full rounded-xl border border-paper-line" />
                      {c.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <Shelf pieces={mixShops(jewellery, fullRows(jewellery.length, 8))} />
          <Link href="/?all=1" className={`${SECONDARY} mt-8 min-h-[52px] w-full px-6 sm:w-auto`}>See everything, {count(listings.length)}</Link>
        </section>
      )}

      <section id="colours" className={`${DAYLIGHT} mt-14 scroll-mt-4 py-10 lg:mt-20 lg:py-14`}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className={`${HEADING} mb-6`}>Shop by colour</h2>
          <ColourChart listings={listings} />
        </div>
      </section>
    </MarketShell>
  );
}
