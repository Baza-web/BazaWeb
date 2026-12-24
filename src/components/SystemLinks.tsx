import { ArrowSquareOut, NAV_ICONS } from "./icons";

/** One of the group's own systems in the menu: its name, and a button for each place to go. Every one opens in a new tab. With nowhere to go yet, it says so. */
export function SystemLinks({
  label,
  iconKey,
  links,
  onNavigate,
}: {
  label: string;
  iconKey: string;
  links: { label: string; href: string }[];
  onNavigate?: () => void;
}) {
  const Icon = NAV_ICONS[iconKey];
  return (
    <div role="group" aria-label={label} className="px-3 py-2">
      <p className="flex items-center gap-3 text-sm font-medium text-ink-200">
        {Icon && <Icon size={20} className="shrink-0 text-ink-400" aria-hidden="true" />}
        {label}
      </p>
      {links.length === 0 && <p className="mt-1 pl-8 text-xs text-ink-400">Not online yet</p>}
      <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
        {links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onNavigate}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white/5 px-1.5 text-xs font-medium text-ink-100 transition-colors hover:bg-white/10 hover:text-white"
          >
            <span className="sr-only">{label}: </span>
            {link.label}
            <ArrowSquareOut size={12} className="shrink-0 text-ink-400" aria-hidden="true" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
    </div>
  );
}
