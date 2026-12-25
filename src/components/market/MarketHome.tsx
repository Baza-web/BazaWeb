import Link from "next/link";
import { colourLabel, hueLabel } from "@/lib/gemColour";
import { MARKET_CATEGORIES, arrangeListings, isSearching, type MarketQuery } from "@/lib/marketSearch";
import { publicTerms } from "@/lib/marketCheckout";
import { isCheckedSeller } from "@/lib/marketTrustRules";
import { listMarketplaceListings, marketplaceCategories, marketplaceShops, savedItemIds } from "@/lib/storefront";
import { amountInViewerCurrency, viewerMoney } from "@/lib/viewerCurrency";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { ColourChart } from "./ColourChart";
import { HeroPicture } from "./HeroPicture";
import { ListingCard, ListingGrid } from "./ListingCard";
import { MarketResults } from "./MarketResults";
import { MarketShell } from "./MarketShell";
import { ShopLogo } from "./ShopLogo";
import { StoneRequest } from "./StoneRequest";
import { RatingLine } from "./Trust";
import { HEADING, PRIMARY, SECONDARY } from "./look";

const NEWEST = 9;
const count = (n: number) => (n === 1 ? "1 piece" : `${n.toLocaleString("en-US")} pieces`);

const HOW = (throughUs: boolean) => [
  { title: "Know the seller", text: "“Checked seller” means we have seen who runs the shop and spoken with them. Reviews come only from people who ordered there." },
  { title: "Read the label", text: "Weight, treatment, origin and report are written on every loose stone. If the seller left something out, the label says so." },
  { title: "Ask the seller", text: throughUs ? "Every piece belongs to a shop. You ask them, agree the price and pay here. We keep the money until the piece is on its way, and longer when the shop is new." : "Every piece belongs to a shop. You message them, agree the price and buy from them directly." },
  { title: "Check the report", text: "When a piece shows a lab certificate, you can open it on the lab's own page before you pay." },
];

function titleOf(q: MarketQuery): string {
  if (q.q) return `Results for “${q.q}”${q.category ? ` in ${q.category.label}` : ""}`;
  if (q.colour) return `${colourLabel(q.colour)} and its neighbours`;
  return q.category?.label ?? (q.weight || q.untreated || q.certified || q.min || q.max ? "What matches" : "Everything");
}

/**
 * The platform's own marketplace at the bare GEMFLOW_HOME_HOST root: every
 * public piece of every shop that switched its public shop on. With a search,
 * colour or filter in the address it is the results page instead.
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
        <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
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

  const empty = listings.length === 0;
  const kinds = MARKET_CATEGORIES.map((c) => ({ ...c, pieces: listings.filter((l) => l.category === c.category).length })).filter((c) => c.pieces > 0);
  return (
    <MarketShell stocked={stocked} front>
      <section className="relative overflow-hidden bg-paper-blue text-white">
        <div className="relative z-[1] mx-auto max-w-7xl px-4 pt-8 sm:px-6 xl:py-16">
          <div className="min-w-0 xl:w-[53%]">
            <h1 className="max-w-2xl text-[2.15rem] font-bold leading-[1.02] tracking-tight [text-wrap:balance] sm:text-6xl">Every stone comes in its own paper. Open it.</h1>
            <p className="mb-6 mt-4 max-w-xl text-[17px] leading-relaxed text-[#dbe6f7]">Gems and jewellery straight from the people who trade them, with weight, treatment, origin and report written on the outside.</p>
            <StoneRequest />
          </div>
        </div>
        <HeroPicture />
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {empty ? (
          <section className="mt-12 max-w-2xl">
            <h2 className={HEADING}>The first stones are on their way</h2>
            <p className="mt-2 text-lg leading-relaxed text-paper-muted">Shops are choosing what to show here. Have gems or jewellery to sell? Yours could be first.</p>
            <Link href="/open-shop" className={`${PRIMARY} mt-5`}>Open a free shop</Link>
          </section>
        ) : (
          <section aria-label="Newest pieces" className="mt-12">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <h2 className={HEADING}>Newest papers</h2>
              <ViewerCurrencySwitch current={viewer.currency} />
            </div>
            <ListingGrid>
              {listings.slice(0, NEWEST).map((l) => (
                <ListingCard key={l.itemId} listing={l} viewer={viewer} href={`/listing/${l.itemId}`} saved={saved.includes(l.itemId)} />
              ))}
            </ListingGrid>
            <Link href="/?all=1" className={`${SECONDARY} mt-6 min-h-[48px] w-full sm:w-auto`}>See everything, {count(listings.length)}</Link>
          </section>
        )}

        <section id="colours" className="mt-16 scroll-mt-4">
          <h2 className={`${HEADING} mb-5`}>Point at the colour you want</h2>
          <ColourChart listings={listings} preview={empty} />
        </section>

        {!empty && (
          <div className="mt-16 grid gap-x-14 gap-y-12 lg:grid-cols-2">
            <section>
              <h2 className={HEADING}>By kind of piece</h2>
              <ul className="mt-4 border-t border-paper-ink">
                {kinds.map((c) => (
                  <li key={c.slug} className="border-b border-paper-line">
                    <Link href={`/?category=${c.slug}`} className="flex min-h-[56px] items-center justify-between gap-4 text-lg font-semibold hover:bg-paper-pale">
                      {c.label}
                      <span className="font-label text-[15px] font-normal text-paper-muted">{count(c.pieces)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            {shops.length > 0 && (
              <section id="shops" className="scroll-mt-4">
                <h2 className={HEADING}>Shops</h2>
                <ul className="mt-4 border-t border-paper-ink">
                  {shops.map((shop) => (
                    <li key={shop.id} className="border-b border-paper-line">
                      <Link href={`/shops/${shop.slug}`} prefetch={false} className="flex min-h-[56px] items-center gap-4 py-2 hover:bg-paper-pale">
                        <ShopLogo src={shop.logoUrl} size={44} />
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          <span className="block text-lg font-semibold">{shop.name}</span>
                          {(shop.rating || isCheckedSeller(shop.marketChecks)) && (
                            <span className="flex flex-wrap items-center gap-x-3 text-[14px] text-paper-muted">
                              {isCheckedSeller(shop.marketChecks) && <span className="font-semibold text-paper-blue">Checked seller</span>}
                              {shop.rating && <RatingLine rating={shop.rating} />}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 font-label text-[15px] text-paper-muted">{count(shop.pieces)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        <section className="mt-16">
          <h2 className={HEADING}>How buying here works</h2>
          <ul className="mt-5 grid gap-x-10 gap-y-7 border-t border-paper-ink pt-6 sm:grid-cols-2 lg:grid-cols-4">
            {HOW((await publicTerms()) !== null).map(({ title, text }) => (
              <li key={title}>
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="mt-1.5 leading-relaxed text-paper-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </MarketShell>
  );
}
