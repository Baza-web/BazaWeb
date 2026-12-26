import Link from "next/link";
import { after } from "next/server";
import { GemlogLogo } from "@/components/GemlogSign";
import { MagnifyingGlass } from "@/components/icons";
import { getSession } from "@/lib/auth";
import { getBuyer } from "@/lib/buyer";
import { gemLogUrl } from "@/lib/externalApp";
import { gemLabPublicUrl } from "@/lib/gemlab";
import { gemStyle, type GemField } from "@/lib/gemField";
import { MARKET_CATEGORIES, type MarketCategory } from "@/lib/marketSearch";
import { savedItemIds } from "@/lib/storefront";
import { endTrials } from "@/lib/upgrade";
import { KeptLink } from "./KeptLink";
import { MARKET_PAGE } from "./look";

/**
 * The frame round every marketplace page, the same for a visitor, a buyer and a
 * seller: search, what kinds of piece there are, and one way to sign in. What
 * the marketplace is and how it works is explained at GemLog OS, not here.
 */
export async function MarketShell({
  children,
  q = "",
  category = null,
  stocked,
  gem,
}: {
  children: React.ReactNode;
  q?: string;
  category?: MarketCategory | null;
  /** ItemCategory values with at least one public piece. */
  stocked: { has(category: string): boolean };
  /** The colour of the stone this page is about. Without it: sapphire blue. */
  gem?: GemField;
}) {
  const [session, buyer, saved] = await Promise.all([getSession(), getBuyer(), savedItemIds()]);
  after(() => endTrials());
  const checkUrl = gemLabPublicUrl();
  const kinds = MARKET_CATEGORIES.filter((c) => stocked.has(c.category));
  const accounts = [...(buyer ? [{ href: "/my-orders", label: "My orders" }] : []), ...(session ? [{ href: "/my-shop", label: "My shop" }] : [])];
  const link = "inline-flex min-h-[44px] items-center whitespace-nowrap text-[15px] font-medium underline-offset-4 hover:underline";
  const kind = (on: boolean) => `${link} ${on ? "font-bold underline" : "text-paper-muted hover:text-paper-ink"}`;
  const button = "inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg bg-paper-ink px-4 text-[15px] font-semibold text-paper-page hover:bg-gem hover:text-gem-ink sm:px-5";

  return (
    <div className={`${MARKET_PAGE} flex flex-col`} style={gem && gemStyle(gem)}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-20 focus:bg-paper-field focus:px-4 focus:py-2 focus:outline focus:outline-2 focus:outline-paper-blue">
        Skip to the pieces
      </a>
      <header className="relative z-[2] border-b border-paper-line print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-2.5 sm:px-6 lg:flex-nowrap lg:gap-x-8">
          <Link href="/" className="inline-flex min-h-[48px] items-center" aria-label="GemLog Marketplace, front page">
            <GemlogLogo size={38} market />
          </Link>
          <form action="/" role="search" className="order-last flex w-full lg:order-none lg:min-w-0 lg:flex-1">
            <input key={q} type="search" name="q" defaultValue={q} maxLength={80} aria-label="Search gems and jewellery" placeholder="Search a stone, colour, origin or shop" className="h-12 min-w-0 flex-1 rounded-l-lg border border-r-0 border-[#7e8da1] bg-paper-field px-4 text-base text-paper-ink placeholder:text-paper-muted focus:border-paper-blue focus:outline-none focus:ring-2 focus:ring-inset focus:ring-paper-blue" />
            <button type="submit" aria-label="Search" className="grid h-12 w-14 shrink-0 place-items-center rounded-r-lg bg-paper-ink text-paper-page hover:bg-gem hover:text-gem-ink">
              <MagnifyingGlass size={22} weight="bold" aria-hidden="true" />
            </button>
          </form>
          <nav aria-label="Your account" className="ml-auto flex items-center gap-4 sm:gap-6">
            <KeptLink initial={saved.length} className={link} />
            {accounts.map((a, i) => (
              <Link key={a.href} href={a.href} className={i === accounts.length - 1 ? button : `${link} hidden sm:inline-flex`}>{a.label}</Link>
            ))}
            {accounts.length === 0 && <Link href="/my-orders/sign-in" className={button}>Sign in</Link>}
          </nav>
        </div>
        <nav aria-label="Kinds of piece" className="mx-auto flex max-w-7xl gap-x-6 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6 lg:gap-x-8 [&::-webkit-scrollbar]:hidden">
          {kinds.map((c) => (
            <Link key={c.slug} href={`/?category=${c.slug}`} aria-current={category?.slug === c.slug ? "page" : undefined} className={kind(category?.slug === c.slug)}>
              {c.label}
            </Link>
          ))}
          {kinds.length > 0 && <a href="/#colours" className={kind(false)}>By colour</a>}
          {kinds.length > 0 && <a href="/#shops" className={kind(false)}>Shops</a>}
          {!session && <Link href="/open-shop" className={`${kind(false)} lg:ml-auto`}>Sell</Link>}
        </nav>
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="mt-20 border-t border-paper-line print:hidden">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-8 px-4 pb-6 pt-10 sm:px-6 md:grid-cols-3">
          <FooterLinks title="Buying" links={[{ href: "/?all=1", label: "Everything for sale" }, { href: "/my-orders", label: "My orders" }, { href: "/favourites", label: "Kept aside" }, ...(checkUrl ? [{ href: checkUrl, label: "Check a lab report" }] : [])]} />
          <FooterLinks title="Selling" links={[{ href: "/open-shop", label: "Open a free shop" }, { href: "/login", label: "Sign in to my shop" }]} />
          <FooterLinks title="Help" links={[{ href: "/help", label: "Ask us a question" }, { href: `${gemLogUrl()?.replace(/\/$/, "") ?? ""}/about#marketplace`, label: "How the marketplace works" }]} />
        </div>
        <p className="px-4 py-5 text-center text-[14px] text-paper-muted">GemLog Marketplace, a product of Baza Boutique.</p>
      </footer>
    </div>
  );
}

function FooterLinks({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <p className="font-bold">{title}</p>
      <ul className="mt-1">
        {links.map((l) => (
          <li key={l.label}>
            <a href={l.href} className="inline-flex min-h-[44px] items-center text-[16px] underline-offset-4 hover:underline">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
