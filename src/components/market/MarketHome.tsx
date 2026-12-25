import Link from "next/link";
import { mixShops } from "@/lib/brandShops";
import { houseShop } from "@/lib/houseShops";
import { photoAt } from "@/lib/shopifyStones";
import { colourLabel, hueLabel } from "@/lib/gemColour";
import { MARKET_CATEGORIES, arrangeListings, isSearching, type MarketQuery } from "@/lib/marketSearch";
import { publicTerms } from "@/lib/marketCheckout";
import { ANSWER_DAYS } from "@/lib/marketOrderRules";
import { isCheckedSeller } from "@/lib/marketTrustRules";
import { listMarketplaceListings, marketplaceCategories, marketplaceShops, savedItemIds } from "@/lib/storefront";
import { amountInViewerCurrency, viewerMoney } from "@/lib/viewerCurrency";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import { ColourChart } from "./ColourChart";
import { GemStage, SampleLabel } from "./GemStage";
import { ListingCard, ListingGrid } from "./ListingCard";
import { MarketResults } from "./MarketResults";
import { MarketShell } from "./MarketShell";
import { SellerPitch } from "./SellerPitch";
import { ShopLogo } from "./ShopLogo";
import { stoneOfTheDay } from "./showpieces";
import { StoneRequest } from "./StoneRequest";
import { RatingLine } from "./Trust";
import { DAYLIGHT, HEADING, LINER, ON_GEM_QUIET, PRIMARY, SECONDARY, TITLE } from "./look";

/** How many of the newest to show: full rows in two columns and in three, so none stands alone. */
const newest = (pieces: number) => (pieces >= 12 ? 12 : pieces >= 6 ? 6 : pieces);
const count = (n: number) => (n === 1 ? "1 piece" : `${n.toLocaleString("en-US")} pieces`);

const how = (throughUs: boolean) => [
  { title: "Choose your seller", text: "“Checked seller” means we have seen the owner's ID or company papers and spoken with them. It is about the seller: we don't test the pieces." },
  { title: "Buy it, or make an offer", text: `You pay nothing at this point. The shop has ${ANSWER_DAYS} days to answer you.` },
  { title: "Check the report", text: "When a piece shows a lab certificate, you can open it on the lab's own page before you pay." },
  throughUs
    ? { title: "Pay here", text: "We keep the money until the piece is on its way, and longer when the shop is new. If something is wrong, tell us at once." }
    : { title: "Pay the shop directly", text: "You deal with the seller themselves, and we take no commission. Only people who ordered there can leave a review." },
];

function titleOf(q: MarketQuery): string {
  if (q.q) return `Results for “${q.q}”${q.category ? ` in ${q.category.label}` : ""}`;
  if (q.colour) return `${colourLabel(q.colour)} and its neighbours`;
  return q.category?.label ?? (q.weight || q.untreated || q.certified || q.min || q.max ? "What matches" : "Everything");
}

/**
 * The marketplace's front page (src/middleware.ts says at which address): every
 * public piece of every shop that switched its public shop on. With a search,
 * colour or filter in the address it is the results page instead.
 */
export async function MarketHome({ query }: { query: MarketQuery }) {
  const searching = isSearching(query);
  const [listings, stocked, viewer, shops, saved, terms] = await Promise.all([
    listMarketplaceListings({ q: query.q, category: query.category }),
    marketplaceCategories(),
    viewerMoney(),
    searching ? [] : marketplaceShops(),
    savedItemIds(),
    publicTerms(),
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
  const today = stoneOfTheDay(new Date());
  const kinds = MARKET_CATEGORIES.map((c) => ({ ...c, pieces: listings.filter((l) => l.category === c.category).length })).filter((c) => c.pieces > 0);
  return (
    <MarketShell stocked={stocked} front>
      <GemStage today={today}>
        <h1 className="font-gem text-[clamp(2.35rem,10.4vw,3rem)] leading-[1.04] lg:text-[clamp(3rem,4.7vw,4.6rem)]">See the stone. Know&nbsp;the&nbsp;seller.</h1>
        <p className="mt-4 max-w-md text-[17px] leading-relaxed text-paper-muted lg:text-lg">Gems and fine jewellery, sold directly by the people who trade them.</p>
        <div className="mt-6 flex flex-wrap gap-2.5 sm:gap-3">
          <Link href={empty ? "#colours" : "/?all=1"} className={`${PRIMARY} !px-5`}>{empty ? "See the colours" : "See the stones"}</Link>
          <Link href="/open-shop" className={`${ON_GEM_QUIET} !px-4`}>Sell yours here, free</Link>
        </div>
      </GemStage>

      <div className="relative mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:pt-8">
        <StoneRequest />
      </div>

      {empty && <SellerPitch first terms={terms} />}

      {!empty && (
        <section aria-label="Newest pieces" className="mx-auto mt-20 max-w-7xl px-4 sm:px-6 lg:mt-28">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <h2 className={TITLE}>Fresh from the trade</h2>
            <ViewerCurrencySwitch current={viewer.currency} />
          </div>
          <ListingGrid>
            {mixShops(listings, newest(listings.length)).map((l) => (
              <ListingCard key={l.itemId} listing={l} viewer={viewer} href={`/listing/${l.itemId}`} saved={saved.includes(l.itemId)} />
            ))}
          </ListingGrid>
          <Link href="/?all=1" className={`${SECONDARY} mt-10 min-h-[52px] w-full px-7 sm:w-auto`}>See everything, {count(listings.length)}</Link>
        </section>
      )}

      {shops.length > 0 && (
        <section id="shops" className="mx-auto mt-20 max-w-7xl scroll-mt-4 px-4 sm:px-6 lg:mt-32">
          <h2 className={`${TITLE} mb-8`}>Shops</h2>
          <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {shops.map((shop) => {
              const house = houseShop(shop.id, shop.name);
              const cover = house?.phone;
              return (
                <li key={shop.slug}>
                  <Link href={`/shops/${shop.slug}`} prefetch={false} className="group block">
                    <span className={`relative block aspect-[3/2] overflow-hidden rounded-2xl ${LINER}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {(cover || shop.photo) && <img src={cover ?? photoAt(shop.photo!, 800)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none" />}
                      {!cover && <span className="absolute bottom-4 left-4"><ShopLogo src={shop.logoUrl} size={64} fill={shop.by !== null} /></span>}
                    </span>
                    <span className="mt-4 flex items-baseline justify-between gap-4">
                      <span className="min-w-0 font-gem text-2xl leading-tight underline-offset-4 [overflow-wrap:anywhere] group-hover:underline">{shop.name}</span>
                      <span className="shrink-0 text-base text-paper-muted">{count(shop.pieces)}</span>
                    </span>
                    {house?.line && <span className="mt-1 block text-[17px]">{house.line}</span>}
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

      <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6 lg:mt-32">
        <SampleLabel today={today} />
      </section>

      <section id="colours" className={`${DAYLIGHT} mt-20 scroll-mt-4 py-16 lg:mt-32 lg:py-28`}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className={`${TITLE} mb-8`}>Point at the colour you want</h2>
          <ColourChart listings={listings} preview={empty} />
        </div>
      </section>

      {!empty && (
        <div className="mx-auto mt-20 max-w-7xl px-4 sm:px-6 lg:mt-32">
          <section>
            <h2 className={HEADING}>By kind of piece</h2>
            <ul className="mt-6 border-t border-paper-line">
              {kinds.map((c) => (
                <li key={c.slug} className="border-b border-paper-line">
                  <Link href={`/?category=${c.slug}`} className="flex min-h-[64px] items-center justify-between gap-4 text-xl font-medium underline-offset-4 hover:underline">
                    {c.label}
                    <span className="text-base font-normal text-paper-muted">{count(c.pieces)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {!empty && <SellerPitch terms={terms} />}

      <section className="mx-auto -mb-6 mt-20 max-w-7xl px-4 sm:px-6 lg:mt-32">
        <h2 className={TITLE}>Buy as the trade buys</h2>
        <ol className="mt-8 border-t-2 border-paper-ink">
          {how(terms !== null).map(({ title, text }) => (
            <li key={title} className="grid gap-x-14 gap-y-1.5 border-b border-paper-line py-5 md:grid-cols-2 md:items-baseline md:py-7">
              <h3 className="font-gem text-2xl leading-tight md:text-3xl">{title}</h3>
              <p className="max-w-xl text-[17px] leading-relaxed text-paper-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </MarketShell>
  );
}
