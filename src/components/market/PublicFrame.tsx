import Link from "next/link";
import { GemlogLogo } from "@/components/GemlogSign";
import { gemStyle, GEM_FIELDS } from "@/lib/gemField";
import { marketUrl } from "@/lib/externalApp";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { MarketShell } from "./MarketShell";
import { SHOWPIECES } from "./showpieces";
import { MARKET_PAGE, SECONDARY, TITLE } from "./look";

export type StoneKey = (typeof SHOWPIECES)[number]["key"];

/**
 * The frame of every page a stranger sees that isn't a piece or a shop: About,
 * Pricing, Sign up, Sign in and Help. On the marketplace's own address it is the
 * marketplace's frame, so moving between them feels like one website. On any
 * other address (the ERP's own, a business's own) the marketplace's links would
 * lead nowhere, so it keeps the look and leaves them out, but for one link to the marketplace itself.
 *
 * `public-page` (globals.css) gives the ERP's shared form pieces the same look.
 */
export async function PublicFrame({ stone, business = null, signingIn = false, children }: { stone: StoneKey; signingIn?: boolean; /** On a business's own address: whose page it is. */ business?: { name: string; logoUrl: string | null } | null; children: React.ReactNode }) {
  const gem = GEM_FIELDS[SHOWPIECES.find((s) => s.key === stone)!.hue];
  if (await isMarketplaceHost()) {
    return (
      <MarketShell stocked={await marketplaceCategories()} gem={gem} signingIn={signingIn}>
        <div className="public-page">{children}</div>
      </MarketShell>
    );
  }
  const market = marketUrl();
  const link = "inline-flex min-h-[44px] items-center text-[15px] font-medium underline-offset-4 hover:underline";
  return (
    <div className={`${MARKET_PAGE} flex flex-col`} style={gemStyle(gem)}>
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-6 px-4 py-2 sm:px-6">
        {business?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={business.logoUrl} alt={business.name} className="h-14 w-auto max-w-[60%] object-contain" />
        ) : business ? (
          <span className="inline-flex min-h-[48px] items-center font-gem text-2xl [overflow-wrap:anywhere]">{business.name}</span>
        ) : (
          <span className="inline-flex min-h-[48px] items-center">
            <GemlogLogo size={36} />
          </span>
        )}
        <nav className="flex items-center gap-5 sm:gap-7">
          <Link href="/help?product=gemlog-os" className={link}>Help</Link>
          {!business && market && (
            <a href={market} className={`${SECONDARY} !px-3 sm:!px-5`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/market/gem/ruby-s.webp" alt="" width={24} height={24} className="hidden h-6 w-6 sm:block" />
              <span><span className="hidden sm:inline">GemLog </span>Marketplace</span>
            </a>
          )}
        </nav>
      </header>
      <main className="public-page flex-1">{children}</main>
      <footer className="gem-glow mt-20 border-t border-paper-line px-4 py-6 text-center text-[14px]">GemLog OS, a product of Baza Boutique.</footer>
    </div>
  );
}

/**
 * The top of such a page: what it is, on a stone's colour, as on the front page.
 * On a phone the text under the title runs below the stone, so it gets the whole
 * width; a `large` band shows its stone first, as big as the front page does.
 */
export function GemBand({ stone, title, children, large = false }: { stone: StoneKey; title: string; children?: React.ReactNode; large?: boolean }) {
  return (
    <section className="gem-glow gem-ray relative overflow-hidden border-b border-paper-line">
      <div className={`mx-auto grid max-w-7xl items-center gap-x-4 px-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6 lg:gap-x-16 ${large ? "pb-12 pt-6 sm:py-10 lg:py-16" : "grid-cols-[minmax(0,1fr)_auto] py-7 lg:py-10"}`}>
        <h1 className={`${TITLE} ${large ? "sm:self-end" : children ? "sm:self-end" : ""}`}>{title}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/market/gem/${stone}.webp`} alt="" width={1000} height={1000} className={`h-auto relative drop-shadow-[0_22px_26px_rgba(0,0,0,.55)] sm:row-span-2 ${large ? "order-first mb-3 w-[60vw] justify-self-center sm:order-none sm:mb-0 sm:w-[34vw] sm:max-w-[420px]" : "w-[28vw] max-w-[250px]"}`} />
        {children && <div className={large ? "sm:self-start" : "col-span-2 sm:col-span-1 sm:self-start"}>{children}</div>}
      </div>
    </section>
  );
}
/** The line under a GemBand's title. */
export const BAND_TEXT = "mt-3 max-w-xl text-[17px] leading-relaxed text-paper-muted sm:text-lg";
