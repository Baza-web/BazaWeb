"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowSquareOut, NAV_ICONS } from "./icons";

export function NavLink({
  href,
  label,
  iconKey,
  external = false,
  onNavigate,
  siblingHrefs = [],
}: {
  href: string;
  label: string;
  iconKey: string;
  /** A link that leaves the app: opens in a new tab, is never "the current page", and says so. */
  external?: boolean;
  onNavigate?: () => void;
  /** Every href in the same menu — lets a nested entry (/inventory/where) win over its parent (/inventory) instead of both lighting up. */
  siblingHrefs?: string[];
}) {
  const pathname = usePathname();
  const matches = (h: string) => pathname === h || pathname.startsWith(h + "/");
  const active = !external && matches(href) && !siblingHrefs.some((h) => h.length > href.length && matches(h));
  const Icon = NAV_ICONS[iconKey];

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onNavigate}
        className="group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink-200 transition-colors hover:bg-white/5 hover:text-white"
      >
        {Icon && <Icon size={20} className="shrink-0 text-ink-400 group-hover:text-ink-100" aria-hidden="true" />}
        <span className="min-w-0 flex-1">{label}</span>
        <ArrowSquareOut size={14} className="shrink-0 text-ink-400 group-hover:text-ink-100" aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  }

  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
        active ? "bg-white/10 text-brand-200" : "text-ink-200 hover:bg-white/5 hover:text-white"
      }`}
    >
      <span
        className={`absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-brand-400 transition-opacity ${
          active ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      />
      {Icon && (
        <Icon
          size={20}
          weight={active ? "fill" : "regular"}
          className={active ? "text-brand-300" : "text-ink-400 group-hover:text-ink-100"}
          aria-hidden="true"
        />
      )}
      {label}
    </Link>
  );
}
