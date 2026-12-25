import { GemflowMark } from "@/components/GemflowLogo";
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
import { FIELD, MARKET_PAGE } from "./look";

/** The frame round every marketplace page. The front page has its own, larger search, so it leaves the header's out. */
export async function MarketShell({
  children,
  q = "",
  category = null,
  stocked,
  front = false,
}: {
  children: React.ReactNode;
  q?: string;
  category?: MarketCategory | null;
  /** ItemCategory values with at least one public piece. */
  stocked: { has(category: string): boolean };
  front?: boolean;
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
    <div className={`${MARKET_PAGE} flex flex-col`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-20 focus:bg-white focus:px-4 focus:py-2 focus:outline focus:outline-2 focus:outline-paper-blue">
        Skip to the pieces
      </a>
      <header className="border-b border-paper-ink">
        <div className="mx-auto flex max-w-7xl items-center gap-x-7 px-4 py-2 sm:px-6">
          <Link href="/" className="inline-flex min-h-[44px] items-center gap-2.5 whitespace-nowrap text-xl font-extrabold tracking-tight" aria-label="GemLog Marketplace, front page">
            <GemflowMark size={34} />
            <span className="flex flex-col leading-none">
              GemLog
              <span className="mt-0.5 text-[13px] font-semibold tracking-normal text-paper-muted">Marketplace</span>
            </span>
          </Link>
          <nav aria-label="Marketplace" className="hidden flex-1 gap-6 lg:flex">
            {links.map((l) => <a key={l.label} href={l.href} className={link}>{l.label}</a>)}
          </nav>
          <nav aria-label="Your account" className="ml-auto flex items-center gap-4 sm:gap-6">
            <KeptLink initial={saved.length} className={`${link} underline decoration-paper-line hover:decoration-paper-ink`} />
            <Link href={account.href} className="inline-flex min-h-[44px] items-center whitespace-nowrap bg-paper-ink px-4 text-[15px] font-semibold text-white hover:bg-paper-blue">
              {account.label}
            </Link>
          </nav>
        </div>
        {(links.length > 0 || !front) && (
          <div className={`mx-auto max-w-7xl px-4 pb-3 sm:px-6 ${front ? "lg:hidden" : ""}`}>
            {!front && (
              <form action="/" role="search" className="flex max-w-3xl">
                <input key={q} type="search" name="q" defaultValue={q} maxLength={80} aria-label="Search gems and jewellery" placeholder="A stone, colour, origin or shop" className={`${FIELD} min-w-0 flex-1 font-label placeholder:text-paper-muted`} />
                <button type="submit" className="h-11 shrink-0 bg-paper-ink px-5 text-[15px] font-semibold text-white hover:bg-paper-blue">Search</button>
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

      <footer className="mt-20 bg-paper-ink text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-[2fr_1fr_1fr] sm:px-6">
          <div>
            <p className="text-2xl font-bold tracking-tight">Do you sell gems or jewellery?</p>
            <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-[#c9d3e0]">Open a shop in a few minutes. It is free, and you need no card. {terms ? `You pay only when you sell: ${sellerCost(terms)}.` : "We take no commission."}</p>
            <Link href="/open-shop" className="mt-5 inline-flex min-h-[48px] items-center bg-white px-6 text-[15px] font-bold text-paper-ink hover:bg-paper-pale">
              Open a free shop
            </Link>
          </div>
          <FooterLinks title="Sign in" links={[{ href: "/my-orders", label: "Buyers: my orders" }, { href: "/login", label: "Traders and shops" }, ...(labSignInUrl ? [{ href: labSignInUrl, label: "Gem labs" }] : [])]} />
          <FooterLinks title="GemLog Marketplace" links={[{ href: "/about", label: "About" }, { href: "/open-shop", label: "Open a free shop" }, { href: "/pricing", label: "Stock system and prices" }, { href: "/help", label: "Help" }]} />
        </div>
        <p className="border-t border-white/20 px-4 py-5 text-center text-[13px] text-[#c9d3e0]">GemLog Marketplace, a product of Baza Boutique.</p>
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
            <a href={l.href} className="inline-flex min-h-[44px] items-center text-[15px] text-[#c9d3e0] hover:text-white hover:underline">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
