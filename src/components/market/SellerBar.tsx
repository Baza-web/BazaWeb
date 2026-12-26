"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowSquareOut } from "@/components/icons";
import { BusinessSwitcher } from "@/components/BusinessSwitcher";
import { LogoutButton } from "@/components/LogoutButton";
type LinkedAccountSummary = { staffId: string; businessId: string; businessName: string };

/** Whose shop it is and what a seller can do there, under the marketplace's own header. */
export function SellerBar({ name, tabs, osHref, accounts, businessId, logoutAction }: { name: string; tabs: { href: string; label: string }[]; /** The whole stock system, for a business that has it. */ osHref: string | null; accounts?: LinkedAccountSummary[]; businessId: string; logoutAction: () => Promise<void> }) {
  const path = usePathname();
  // The longest match, so "Brand shops" doesn't also mark "My pieces".
  const here = tabs.map((t) => t.href).filter((h) => path === h || path.startsWith(`${h}/`)).sort((a, b) => b.length - a.length)[0];
  return (
    <div className="public-page seller-page border-b border-paper-line bg-paper-field print:hidden">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 pt-2">
          <p className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{name}</p>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            {accounts && accounts.length > 1 && <BusinessSwitcher accounts={accounts} currentBusinessId={businessId} />}
            {osHref && (
              <a href={osHref} className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap text-[15px] font-semibold underline underline-offset-4 hover:no-underline">
                Open GemLog OS
                <ArrowSquareOut size={16} aria-hidden="true" />
              </a>
            )}
            <LogoutButton logoutAction={logoutAction} />
          </div>
        </div>
        {tabs.length > 0 && (
          <nav aria-label="My shop" className="flex gap-x-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((t) => (
              <Link key={t.href} href={t.href} aria-current={here === t.href ? "page" : undefined} className={`inline-flex min-h-[48px] shrink-0 items-center border-b-2 text-[15px] font-medium ${here === t.href ? "border-paper-ink" : "border-transparent text-paper-muted hover:text-paper-ink"}`}>
                {t.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
