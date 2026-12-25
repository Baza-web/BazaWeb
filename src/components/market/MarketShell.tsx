import { GemlogLogo } from "@/components/GemlogSign";
import Link from "next/link";
import { after } from "next/server";
import { getSession } from "@/lib/auth";
import { getBuyer } from "@/lib/buyer";
import { gemLabPublicUrl, gemLabStaffAppUrl } from "@/lib/gemlab";
import { publicTerms } from "@/lib/marketCheckout";
import { sellerCost } from "@/lib/marketPayRules";
import { MARKET_CATEGORIES, type MarketCategory } from "@/lib/marketSearch";
import { savedItemIds } from "@/lib/storefront";
import { endTrials } from "@/lib/upgrade";
import { KeptLink } from "./KeptLink";
import { gemStyle, type GemField } from "@/lib/gemField";
import { FIELD, HEADING, MARKET_PAGE, ON_GEM } from "./look";

/** The frame round every marketplace page. The front page has its own, larger search, so it leaves the header's out. */
export async function MarketShell({
  children,
  q = "",
  category = null,
  stocked,
  front = false,
  askSellers = true,
  signingIn = false,
  gem,
}: {
  children: React.ReactNode;
  q?: string;
  category?: MarketCategory | null;
  /** ItemCategory values with at least one public piece. */
  stocked: { has(category: string): boolean };
  front?: boolean;
  /** False on the page that opens a shop: it needs no button to itself. */
  askSellers?: boolean;
  /** True on the pages where a trader signs in: the header's black button would be a second "Sign in", for buyers, so it becomes a plain link that says so. */
  signingIn?: boolean;
  /** The colour of the stone this page is about. Without it: sapphire blue, or what the front page is wearing. */
  gem?: GemField;
}) {
  const [session, buyer, saved, terms] = await Promise.all([getSession(), getBuyer(), savedItemIds(), publicTerms()]);
  after(() => endTrials());
  const labSignInUrl = gemLabStaffAppUrl();
  const checkUrl = gemLabPublicUrl();
  const kinds = MARKET_CATEGORIES.filter((c) => stocked.has(c.category));
  const links = [
    ...(kinds.length > 0 ? [{ href: "/?all=1", label: "Everything" }, { href: "/#colours", label: "By colour" }, { href: "/#shops", label: "Shops" }] : []),
    ...(checkUrl ? [{ href: checkUrl, label: "Check a report" }] : []),
    ...(session ? [] : [{ href: "/open-shop", label: "Sell" }]),
    ...(session && buyer ? [{ href: "/my-orders", label: "My orders" }] : []),
  ];
  const account = session ? { href: "/dashboard", label: "My shop" } : buyer ? { href: "/my-orders", label: "My orders" } : { href: "/my-orders/sign-in", label: "Sign in" };
  const link = "inline-flex min-h-[44px] items-center whitespace-nowrap text-[15px] font-medium underline-offset-4 hover:underline";

  return (
    <div className={`${MARKET_PAGE} flex flex-col`} style={gem && gemStyle(gem)}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-20 focus:bg-white focus:px-4 focus:py-2 focus:outline focus:outline-2 focus:outline-paper-blue">
        Skip to the pieces
      </a>
      <header className={front ? "bg-gem text-gem-ink" : "border-b border-paper-line"}>
        <div className="mx-auto flex max-w-7xl items-center gap-x-7 px-4 py-2 sm:px-6">
          <Link href="/" className="inline-flex min-h-[48px] items-center" aria-label="GemLog Marketplace, front page">
            <GemlogLogo size={38} light={!front} plain={front} market />
          </Link>
          <nav aria-label="Marketplace" className="hidden flex-1 gap-6 lg:flex">
            {links.map((l) => <a key={l.label} href={l.href} className={link}>{l.label}</a>)}
          </nav>
          <nav aria-label="Your account" className="ml-auto flex items-center gap-4 sm:gap-6">
            <KeptLink initial={saved.length} className={link} />
            {signingIn && !session ? (
              <Link href={account.href} className={link}><span className="sm:hidden">For buyers</span><span className="hidden sm:inline">Buyers: my orders</span></Link>
            ) : (
            <Link href={account.href} className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full px-5 text-[15px] font-semibold ${front ? "bg-gem-ink text-gem hover:opacity-90" : "bg-paper-ink text-white hover:bg-black"}`}>
              {account.label}
            </Link>
            )}
          </nav>
        </div>
        {/* While nothing is for sale the only link is "Sell", which the first screen shows as a button. */}
        {(!front || links.length > 1) && (
          <div className={`mx-auto max-w-7xl px-4 pb-3 sm:px-6 ${front ? "lg:hidden" : ""}`}>
            {!front && (
              <form action="/" role="search" className="flex max-w-3xl">
                <input key={q} type="search" name="q" defaultValue={q} maxLength={80} aria-label="Search gems and jewellery" placeholder="A stone, colour, origin or shop" className={`${FIELD} min-w-0 flex-1 rounded-r-none border-r-0 placeholder:text-paper-muted`} />
                <button type="submit" className="h-12 shrink-0 rounded-r-xl bg-paper-ink px-5 text-[15px] font-semibold text-white hover:bg-black">Search</button>
              </form>
            )}
            {links.length > 0 && (
              <nav aria-label="Look around" className="-mb-2 flex flex-wrap gap-x-5 lg:hidden">
                {links.map((l) => <a key={l.label} href={l.href} className={link}>{l.label}</a>)}
              </nav>
            )}
            {!front && kinds.length > 1 && (
              <nav aria-label="Kinds of piece" className="-mb-2 mt-1 hidden flex-wrap gap-x-5 lg:flex">
                {kinds.map((c) => (
                  <Link key={c.slug} href={`/?category=${c.slug}`} aria-current={category?.slug === c.slug ? "page" : undefined} className={`${link} ${category?.slug === c.slug ? "font-bold underline" : "text-paper-muted"}`}>
                    {c.label}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        )}
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="mt-20 overflow-hidden bg-gem text-gem-ink">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-6 pt-14 sm:grid-cols-[2fr_1fr_1fr] sm:px-6">
          <div>
            {askSellers && <>
            <p className={HEADING}>Do you sell gems or jewellery?</p>
            <p className="mt-3 max-w-sm text-[17px] leading-relaxed">Open a shop in a few minutes. It is free, and you need no card. {terms ? `You pay only when you sell: ${sellerCost(terms)}.` : "We take no commission."}</p>
            <Link href="/open-shop" className={`${ON_GEM} mt-6`}>Open a free shop</Link>
            </>}
          </div>
          <FooterLinks title="Sign in" links={[{ href: "/my-orders", label: "Buyers: my orders" }, { href: "/login", label: "Traders and shops" }, ...(labSignInUrl ? [{ href: labSignInUrl, label: "Gem labs" }] : [])]} />
          <FooterLinks title="GemLog Marketplace" links={[{ href: "/about", label: "About" }, { href: "/open-shop", label: "Open a free shop" }, { href: "/pricing", label: "Stock system and prices" }, { href: "/help", label: "Help" }]} />
        </div>
        <p className="px-4 py-4 text-center text-[14px]">GemLog Marketplace, a product of Baza Boutique.</p>
        <p aria-hidden="true" className="-mb-[.05em] select-none whitespace-nowrap text-center font-caslon text-[27vw] leading-[.8] tracking-[-0.04em]">GemLog</p>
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
