import Link from "next/link";

const TABS = [
  { href: "/name-necklaces", label: "One name" },
  { href: "/name-necklaces/list", label: "Many customers" },
];

export function NecklaceTabs({ current }: { current: string }) {
  return (
    <nav aria-label="Name necklaces" className="flex gap-1 border-b border-stone-200">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? "page" : undefined}
          className={`-mb-px inline-flex min-h-[44px] items-center border-b-2 px-4 text-sm font-medium transition-colors ${
            tab.href === current ? "border-brand-600 text-ink-900" : "border-transparent text-stone-600 hover:text-ink-900"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
