import Link from "next/link";
import { ChatCircle, Diamond, Globe, SealCheck } from "@/components/icons";
import { MARKET_CATEGORIES, type MarketQuery } from "@/lib/marketSearch";
import { listMarketplaceListings, marketplaceCategories, marketplaceShops } from "@/lib/storefront";
import { viewerMoney } from "@/lib/viewerCurrency";
import { MarketResults } from "./MarketResults";
import { MarketShell } from "./MarketShell";
import { ShopLogo } from "./ShopLogo";

const PROMISES = [
  { icon: ChatCircle, title: "Talk to the seller", text: "Every piece belongs to a shop. You message them directly and buy from them." },
  { icon: SealCheck, title: "Check the certificate", text: "When a piece shows a lab certificate, you can verify it on the lab's own page." },
  { icon: Globe, title: "Prices you can read", text: "See the seller's own price, with a close figure in your currency beside it." },
];

/**
 * The platform's own marketplace at the bare GEMFLOW_HOME_HOST root: every
 * public piece of every shop that switched its public shop on. With a search,
 * category or filter in the address it is the results page instead.
 */
export async function MarketHome({ query }: { query: MarketQuery }) {
  const searching = Boolean(query.q || query.category);
  const [listings, stocked, viewer, shops] = await Promise.all([
    listMarketplaceListings({ q: query.q, category: query.category }),
    marketplaceCategories(),
    viewerMoney(),
    searching ? [] : marketplaceShops(),
  ]);
  const empty = stocked.size === 0;

  if (searching) {
    const title = query.q ? `Results for “${query.q}”${query.category ? ` in ${query.category.label}` : ""}` : query.category!.label;
    return (
      <MarketShell q={query.q} category={query.category} stocked={stocked}>
        <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
          <MarketResults as="h1" title={title} base="/" query={query} listings={listings} viewer={viewer} />
        </div>
      </MarketShell>
    );
  }

  const tile = "flex w-[5.5rem] flex-col items-center gap-2 text-center text-sm font-medium sm:w-32";
  const circle = "flex h-[5.5rem] w-[5.5rem] items-center justify-center overflow-hidden rounded-full border-4 border-white bg-stone-100 text-brand-700 shadow-card sm:h-32 sm:w-32";
  return (
    <MarketShell stocked={stocked}>
      <section className="bg-brand-100 px-4 pb-20 pt-9 text-center sm:pb-24 sm:pt-12">
        <h1 className="mx-auto max-w-3xl [text-wrap:balance] font-display text-3xl font-semibold leading-tight sm:text-5xl">Gems and jewellery, straight from the people who trade them</h1>
      </section>
      <div className="-mt-14 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mt-16 [&::-webkit-scrollbar]:hidden">
        <ul className="mx-auto flex w-max gap-4 sm:gap-7" aria-label={empty ? "What you will find here" : "Shop by category"}>
          {MARKET_CATEGORIES.filter((c) => (empty ? c.slug !== "other" : stocked.has(c.category))).map((c) => {
            const photo = stocked.get(c.category);
            const inside = (
              <>
                <span className={circle}>
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                  ) : (
                    <Diamond size={36} weight="light" aria-hidden="true" />
                  )}
                </span>
                {c.label}
              </>
            );
            return <li key={c.slug}>{empty ? <span className={tile}>{inside}</span> : <Link href={`/?category=${c.slug}`} className={`group ${tile} rounded-xl hover:underline`}>{inside}</Link>}</li>;
          })}
        </ul>
      </div>

      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        {empty ? (
          <section className="mx-auto max-w-xl py-8 text-center">
            <h2 className="font-display text-2xl font-semibold sm:text-3xl">The first pieces are on their way</h2>
            <p className="mt-2 text-stone-700">Shops are choosing what to show here. Have gems or jewellery to sell? Yours could be first.</p>
            <Link href="/pricing" className="mt-5 inline-flex min-h-[48px] items-center rounded-full bg-ink-900 px-7 text-sm font-semibold text-white hover:bg-ink-800">Open your shop</Link>
          </section>
        ) : (
          <MarketResults title="New in the marketplace" base="/" query={query} listings={listings} viewer={viewer} />
        )}

        {shops.length > 0 && (
          <section className="mt-14">
            <h2 className="font-display text-2xl font-semibold sm:text-3xl">Shops to explore</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => (
                <li key={shop.id}>
                  <Link href={`/shops/${shop.slug}`} prefetch={false} className="flex items-center gap-4 rounded-2xl border border-stone-200 p-4 transition-shadow hover:shadow-card">
                    <ShopLogo src={shop.logoUrl} size={64} />
                    <span className="min-w-0">
                      <span className="block font-semibold [overflow-wrap:anywhere]">{shop.name}</span>
                      <span className="text-sm text-stone-600">{shop.pieces === 1 ? "1 piece" : `${shop.pieces} pieces`}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-14 rounded-2xl bg-brand-50 px-5 py-9 sm:px-10">
          <h2 className="text-center font-display text-2xl font-semibold sm:text-3xl">How buying here works</h2>
          <ul className="mt-6 grid gap-7 sm:grid-cols-3">
            {PROMISES.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon size={28} className="text-brand-700" aria-hidden="true" />
                <h3 className="mt-2 font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-stone-700">{text}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </MarketShell>
  );
}
