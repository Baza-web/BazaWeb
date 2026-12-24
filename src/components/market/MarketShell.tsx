import Link from "next/link";
import { GemflowLogo } from "@/components/GemflowLogo";
import { Heart, MagnifyingGlass, SignIn, Storefront } from "@/components/icons";
import { getSession } from "@/lib/auth";
import { gemLabStaffAppUrl } from "@/lib/gemlab";
import { MARKET_CATEGORIES, type MarketCategory } from "@/lib/marketSearch";

/** The frame round every marketplace page: search first, then the categories that have something in them. */
export async function MarketShell({
  children,
  q = "",
  category = null,
  stocked,
}: {
  children: React.ReactNode;
  q?: string;
  category?: MarketCategory | null;
  /** ItemCategory values with at least one public piece. */
  stocked: { has(category: string): boolean };
}) {
  const session = await getSession();
  const labSignInUrl = gemLabStaffAppUrl();
  const categories = MARKET_CATEGORIES.filter((c) => stocked.has(c.category));
  const iconLink = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium text-ink-900 hover:bg-stone-100";

  return (
    <div className="flex min-h-screen flex-col bg-white text-ink-900">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-20 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-card">
        Skip to the pieces
      </a>
      <header className="border-b border-stone-200">
        <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 pb-3 pt-2 sm:px-6 md:grid-cols-[auto_1fr_auto] md:gap-x-6 md:py-3">
          <Link href="/" className="inline-flex min-h-[44px] items-center rounded-lg" aria-label="GemLog OS marketplace, front page">
            <GemflowLogo size={30} tone="light" wordmarkClassName="text-base sm:text-lg" />
          </Link>
          <nav aria-label="Your account" className="flex items-center md:order-last">
            <Link href="/favourites" className={iconLink}>
              <Heart size={22} aria-hidden="true" />
              <span className="sr-only lg:not-sr-only">Favourites</span>
            </Link>
            {session ? (
              <Link href="/dashboard" className={iconLink}>
                <Storefront size={22} aria-hidden="true" />
                <span className="whitespace-nowrap">My shop</span>
              </Link>
            ) : (
              <Link href="/login" className={iconLink}>
                <SignIn size={22} className="sm:hidden" aria-hidden="true" />
                <span className="whitespace-nowrap">Sign in</span>
              </Link>
            )}
          </nav>
          <form action="/" role="search" className="col-span-2 md:col-span-1">
            <div className="flex h-12 items-center rounded-full border-2 border-ink-900 bg-white pl-5 pr-1 focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-2">
              <input
                key={q}
                type="search"
                name="q"
                defaultValue={q}
                maxLength={80}
                aria-label="Search gems and jewellery"
                placeholder="Search for a stone, colour, origin or shop"
                className="h-full min-w-0 flex-1 bg-transparent text-base text-ink-900 placeholder:text-stone-500 focus:outline-none"
              />
              <button type="submit" aria-label="Search" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700">
                <MagnifyingGlass size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
        {categories.length > 0 && (
          <nav aria-label="Categories" className="mx-auto max-w-7xl overflow-x-auto px-2 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden">
            <ul className="flex w-max gap-1 md:mx-auto">
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/?category=${c.slug}`}
                    aria-current={category?.slug === c.slug ? "page" : undefined}
                    className={`inline-flex min-h-[44px] items-center whitespace-nowrap border-b-2 px-3 text-sm ${
                      category?.slug === c.slug ? "border-ink-900 font-semibold" : "border-transparent text-stone-700 hover:border-stone-300 hover:text-ink-900"
                    }`}
                  >
                    {c.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="mt-16 bg-ink-900 text-ink-100">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-[2fr_1fr_1fr] sm:px-6">
          <div>
            <p className="font-display text-2xl font-semibold text-white">Do you sell gems or jewellery?</p>
            <p className="mt-2 max-w-sm text-sm text-ink-200">Keep your stock in GemLog OS and choose, piece by piece, what buyers can see here. Everything else stays private.</p>
            <Link href="/pricing" className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-white px-6 text-sm font-semibold text-ink-900 hover:bg-brand-100">
              Open your shop
            </Link>
          </div>
          <FooterLinks title="Sign in" links={[{ href: "/login", label: "Traders and shops" }, ...(labSignInUrl ? [{ href: labSignInUrl, label: "Gem labs" }] : [])]} />
          <FooterLinks title="GemLog OS" links={[{ href: "/about", label: "About" }, { href: "/pricing", label: "Pricing" }, { href: "/help", label: "Help" }]} />
        </div>
        <p className="border-t border-white/10 px-4 py-5 text-center text-xs text-ink-200">GemLog OS, a product of Baza Boutique.</p>
      </footer>
    </div>
  );
}

function FooterLinks({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <p className="text-sm font-semibold text-white">{title}</p>
      <ul className="mt-1">
        {links.map((l) => (
          <li key={l.label}>
            <a href={l.href} className="inline-flex min-h-[44px] items-center text-sm text-ink-200 hover:text-white hover:underline">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
