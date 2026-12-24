import Link from "next/link";
import { PublicPrice } from "@/components/PublicPrice";
import { ViewerCurrencySwitch } from "@/components/ViewerCurrencySwitch";
import type { ViewerMoney } from "@/lib/viewerCurrency";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { buildTenantShopUrl, type MarketplaceListing } from "@/lib/storefront";
import { gemLabStaffAppUrl } from "@/lib/gemlab";
import { GemflowLogo, GemflowMark } from "@/components/GemflowLogo";
import { PublicCertificateLine } from "@/components/certification/PublicCertificate";

function titleCase(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
}

/**
 * The platform's own public storefront, aggregating every business that has
 * turned its own /shop on (see src/lib/storefront.ts's listMarketplaceListings).
 * Lives at the bare GEMFLOW_HOME_HOST root (src/app/page.tsx) — a different
 * host than any one tenant's subdomain, so every card links out to that
 * business's own /shop/[sku] as an absolute, external URL.
 */
export function GemflowMarketplace({ listings, viewer }: { listings: MarketplaceListing[]; viewer: ViewerMoney }) {
  const labSignInUrl = gemLabStaffAppUrl();
  return (
    <div className="min-h-screen bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
        <GemflowLogo size={32} wordmarkClassName="text-lg" />
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/about" className="text-ink-300 hover:text-white">
            About
          </Link>
          <Link href="/pricing" className="text-ink-300 hover:text-white">
            Pricing
          </Link>
          <Link
            href="/login"
            className="hidden whitespace-nowrap rounded-lg border border-white/20 px-4 py-2 font-medium text-white transition-colors hover:bg-white/5 sm:inline-block"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-4 pb-10 pt-6 text-center sm:px-8">
        <h1 className="font-display text-3xl font-semibold text-white sm:text-4xl">The GemLog OS marketplace</h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm text-ink-300 sm:text-base">
          Gems and jewellery from the traders and shops on GemLog OS. Each piece belongs to its own
          business. Open one to ask them about it.
        </p>
        <div className="mt-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-brand-300 px-5 py-2.5 text-sm font-semibold text-ink-950 transition-colors hover:bg-brand-200"
          >
            Traders and shops: sign in
          </Link>
          {/* Labs are tenants of the platform too, with their own system and accounts. */}
          {labSignInUrl && (
            <a
              href={labSignInUrl}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/25 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/5"
            >
              Gem labs: sign in
            </a>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-8">
        {listings.length === 0 ? (
          <p className="rounded-2xl border border-white/10 bg-ink-900/60 px-4 py-10 text-center text-sm text-ink-300">
            Nothing featured yet — check back soon.
          </p>
        ) : (
          <>
          <div className="mb-5 flex justify-end">
            <ViewerCurrencySwitch current={viewer.currency} tone="dark" />
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => {
              const url = buildTenantShopUrl(listing.business.slug, `/${encodeURIComponent(listing.sku)}`);
              if (!url) return null;
              return (
                <article
                  key={listing.itemId}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-ink-900/60 transition hover:border-white/20"
                >
                  <a href={url} target="_blank" rel="noreferrer" className="block p-5">
                    <div className="-m-5 mb-3 aspect-square bg-ink-950/60">
                      {listing.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={listing.images[0]} alt={listing.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-ink-700">
                          <GemflowMark size={40} />
                        </div>
                      )}
                    </div>
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-400">{titleCase(listing.category)}</p>
                    <p className="mt-0.5 font-medium text-white">{listing.name}</p>
                    {listing.stone && <p className="mt-0.5 text-sm text-ink-300 [overflow-wrap:anywhere]">{listing.stone}</p>}
                    <div className="mt-1 text-sm font-semibold text-brand-300">{listing.price !== null ? <PublicPrice price={listing.price} viewer={viewer} /> : PRICE_ON_REQUEST}</div>
                    <p className="mt-2 text-xs text-ink-400">{listing.business.name}</p>
                  </a>
                  {/* Outside the card's link on purpose: the verify link goes to the lab, not to the shop. */}
                  {listing.certificates.length > 0 && (
                    <div className="border-t border-white/10 px-5 py-1">
                      {listing.certificates.map((certificate) => (
                        <PublicCertificateLine key={certificate.certificateNumber} certificate={certificate} tone="dark" />
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          </>
        )}
      </section>

      <footer className="border-t border-white/10 py-8 text-center text-xs text-ink-400">
        GemLog OS, a product of Baza Boutique.
      </footer>
    </div>
  );
}
