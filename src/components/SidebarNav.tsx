"use client";

import { Fragment, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { splitMenu } from "@/lib/simpleMenu";
import { NavLink } from "./NavLink";
import { NAV_ICONS } from "./icons";
import { PencilSimple, Check, X, DotsSixVertical, CaretDown } from "./icons";

/** `more`: shown under "More" (the short menu, src/lib/simpleMenu.ts). `key` identifies an entry whose address isn't fixed (a link that leaves the app); everything else is identified by its href. */
type NavItem = { href: string; label: string; iconKey: string; key?: string; external?: boolean; more?: boolean };
const idOf = (item: NavItem) => item.key ?? item.href;

export function SidebarNav({
  nav,
  canEditNav,
  updateNavOrderAction,
  onNavigate,
}: {
  nav: NavItem[];
  canEditNav: boolean;
  updateNavOrderAction: (order: string[]) => Promise<void>;
  onNavigate?: () => void;
}) {
  const [editMode, setEditMode] = useState(false);
  const [items, setItems] = useState(nav);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const pathname = usePathname();
  const [moreToggled, setMoreToggled] = useState<boolean | null>(null);
  // Follow the server's menu when it changes (an entry switched on in
  // Settings, say), but never while someone is rearranging it.
  const [shownNav, setShownNav] = useState(nav);
  if (nav !== shownNav && !editMode) {
    setShownNav(nav);
    setItems(nav);
  }

  // Grouped as the menu shows them, so what is dragged is what is seen.
  function startEditing() {
    const { main, more } = splitMenu(nav);
    setItems([...main, ...more]);
    setEditMode(true);
  }

  function cancelEditing() {
    setItems(nav);
    setEditMode(false);
  }

  function save() {
    startTransition(async () => {
      await updateNavOrderAction(items.map(idOf));
      setEditMode(false);
    });
  }

  function moveItem(from: number, to: number) {
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  if (!editMode) {
    const { main, more } = splitMenu(items);
    const hrefs = items.map((i) => i.href);
    const at = (href: string) => pathname === href || pathname.startsWith(href + "/");
    // The entry for the page on screen: the longest match, as in NavLink.
    const current = items.filter((i) => at(i.href)).sort((a, b) => b.href.length - a.href.length)[0];
    // Opens by itself when the page on screen is in there, until the person decides.
    const moreOpen = moreToggled ?? Boolean(current?.more);
    const link = (item: NavItem) => (
      <NavLink
        key={idOf(item)}
        href={item.href}
        label={item.label}
        iconKey={item.iconKey}
        external={item.external}
        onNavigate={onNavigate}
        siblingHrefs={hrefs}
      />
    );
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4">
          {main.map(link)}
          {more.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setMoreToggled(!moreOpen)}
                aria-expanded={moreOpen}
                aria-controls="sidebar-more"
                className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-ink-200 transition-colors hover:bg-white/5 hover:text-white"
              >
                <CaretDown
                  size={20}
                  className={`shrink-0 text-ink-400 transition-transform motion-reduce:transition-none ${moreOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
                {moreOpen ? "Less" : "More"}
              </button>
              <div id="sidebar-more" hidden={!moreOpen} className="space-y-1">
                {more.map(link)}
              </div>
            </>
          )}
        </nav>
        {canEditNav && (
          <button
            type="button"
            onClick={startEditing}
            className="mx-4 mt-2 flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-ink-400 hover:bg-white/5 hover:text-white"
          >
            <PencilSimple size={15} aria-hidden="true" />
            Edit sidebar order
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 shrink-0 px-4">
        <p className="mb-2 text-xs text-ink-400">Drag to reorder, then Save.</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Check size={14} aria-hidden="true" />
            {pending ? "Saving…" : "Save order"}
          </button>
          <button
            type="button"
            onClick={cancelEditing}
            disabled={pending}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-ink-200 hover:bg-white/20 disabled:opacity-50"
          >
            <X size={14} aria-hidden="true" />
            Cancel
          </button>
        </div>
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4">
        {items.map((item, i) => {
          const Icon = NAV_ICONS[item.iconKey];
          const startsMore = item.more && !items[i - 1]?.more;
          return (
            <Fragment key={idOf(item)}>
              {startsMore && <li className="px-3 pb-1 pt-3 text-xs font-medium text-ink-400">Under &ldquo;More&rdquo;</li>}
              <li
                draggable
                onDragStart={() => setDragIndex(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  // The two groups are fixed; order is changed within one.
                  if (dragIndex !== null && dragIndex !== i && Boolean(items[dragIndex].more) === Boolean(item.more)) moveItem(dragIndex, i);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`flex cursor-grab items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-200 active:cursor-grabbing ${
                  dragIndex === i ? "bg-white/10 opacity-60" : "bg-white/5"
                }`}
              >
                <DotsSixVertical size={16} className="shrink-0 text-ink-400" aria-hidden="true" />
                {Icon && <Icon size={18} className="shrink-0 text-ink-400" aria-hidden="true" />}
                <span className="truncate">{item.label}</span>
              </li>
            </Fragment>
          );
        })}
      </ul>
    </div>
  );
}
