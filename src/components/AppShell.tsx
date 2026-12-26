"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SidebarNav } from "./SidebarNav";
import { ClockButton } from "./ClockButton";
import { LogoutButton } from "./LogoutButton";
import { BusinessSwitcher } from "./BusinessSwitcher";
import { ArrowSquareOut, List, X, ChatCircle, Bell, CaretLeft, CaretRight, Lifebuoy } from "./icons";
import { initials } from "@/lib/utils";
import { GemflowMark } from "./GemflowLogo";

type NavItem = { href: string; label: string; iconKey: string; key?: string; external?: boolean; more?: boolean; links?: { label: string; href: string }[] };
type LinkedAccountSummary = { staffId: string; businessId: string; businessName: string };

export function AppShell({
  nav,
  roleLabel,
  staffName,
  unreadMessages,
  unreadNotifications,
  isClockedIn,
  showClockButton,
  logoutAction,
  canEditNav,
  updateNavOrderAction,
  linkedAccounts,
  currentBusinessId,
  businessName,
  businessLogoUrl,
  practice,
  showPushNudge,
  waitingShop = false,
  showInbox = true,
  notice = null,
  marketHref = null,
  children,
}: {
  nav: NavItem[];
  roleLabel: string;
  staffName: string;
  unreadMessages: number;
  unreadNotifications: number;
  isClockedIn: boolean;
  showClockButton: boolean;
  logoutAction: () => Promise<void>;
  canEditNav: boolean;
  updateNavOrderAction: (order: string[]) => Promise<void>;
  linkedAccounts?: LinkedAccountSummary[];
  currentBusinessId: string;
  businessName: string;
  businessLogoUrl: string | null;
  /** A practice account: say so on every page, so nobody takes it for a real shop. */
  practice: boolean;
  showPushNudge: boolean;
  /** A free shop nobody has approved yet: the only news it waits for. */
  waitingShop?: boolean;
  /** Not for somebody who only runs a shop: the inbox is for the people who work together. */
  showInbox?: boolean;
  /** One line above every page, for example how long the free days last. */
  notice?: React.ReactNode;
  /** The public marketplace, when the menu has no link of its own to it. */
  marketHref?: string | null;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [liveUnreadMessages, setLiveUnreadMessages] = useState(unreadMessages);
  const [liveUnreadNotifications, setLiveUnreadNotifications] = useState(unreadNotifications);
  const [nudgeDismissed, setNudgeDismissed] = useState(true);
  const router = useRouter();

  // The counts above are computed once by the server layout and don't change
  // again until the next full navigation. Poll a lightweight endpoint so the
  // badges update while someone stays on one page (e.g. the Owner sitting on
  // the Dashboard while an Accountant records an Expense elsewhere).
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/notifications/unread-count");
        if (!res.ok || cancelled) return;
        const data = await res.json();
        setLiveUnreadMessages(data.messages);
        setLiveUnreadNotifications(data.notifications);
      } catch {
        // Offline or a transient network hiccup — keep showing the last known counts.
      }
    };
    const interval = setInterval(poll, 20_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    try {
      setNudgeDismissed(localStorage.getItem("gemflow-push-nudge-dismissed") === "1");
    } catch {
      // Private browsing or blocked storage — just don't show the nudge.
    }
  }, []);

  function dismissNudge() {
    setNudgeDismissed(true);
    try {
      localStorage.setItem("gemflow-push-nudge-dismissed", "1");
    } catch {
      // Nothing to persist — it'll just show again next load, which is fine.
    }
  }

  return (
    <div className="flex min-h-screen">
      {menuOpen && (
        <button
          aria-label="Dismiss menu overlay"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
        />
      )}

      <aside
        className={`bg-sidebar-sheen fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 transform flex-col bg-ink-950 py-6 transition-transform duration-200 print:hidden md:sticky md:bottom-auto md:z-auto md:h-screen md:w-60 md:translate-x-0 ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-8 flex shrink-0 items-center justify-between px-6">
          <div className="flex min-w-0 items-center gap-2">
            {businessLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={businessLogoUrl} alt="" className="h-9 w-9 shrink-0 object-contain" />
            ) : (
              <GemflowMark size={36} />
            )}
            <h1 className="truncate font-display text-xl font-semibold text-white">{businessName}</h1>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="cursor-pointer text-ink-400 hover:text-white md:hidden"
            aria-label="Close menu"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <SidebarNav
          nav={nav}
          canEditNav={canEditNav}
          updateNavOrderAction={updateNavOrderAction}
          onNavigate={() => setMenuOpen(false)}
        />
        {marketHref && (
          <a
            href={marketHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMenuOpen(false)}
            className="group mx-3 mt-3 flex min-h-[60px] shrink-0 items-center gap-3 rounded-xl bg-white/[0.07] px-3 text-sm font-medium text-white transition-colors hover:bg-white/[0.13]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/market/gem/sapphire-s.webp" alt="" width={36} height={36} className="h-9 w-9 shrink-0 transition-transform duration-300 group-hover:rotate-12 motion-reduce:transition-none" />
            <span className="min-w-0 flex-1 leading-tight">Go to the marketplace</span>
            <ArrowSquareOut size={16} className="shrink-0 text-ink-300" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-stone-200 bg-white/90 px-4 py-3 backdrop-blur print:hidden sm:px-6">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="cursor-pointer p-1.5 text-stone-500 hover:text-ink-900 md:hidden"
              aria-label="Open menu"
            >
              <List size={22} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="cursor-pointer rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-ink-900"
              aria-label="Go back"
              title="Go back"
            >
              <CaretLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => router.forward()}
              className="cursor-pointer rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-ink-900"
              aria-label="Go forward"
              title="Go forward"
            >
              <CaretRight size={18} aria-hidden="true" />
            </button>
            <span className="ml-2 hidden text-sm text-stone-500 sm:inline">{roleLabel}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {linkedAccounts && linkedAccounts.length > 1 && (
              <BusinessSwitcher accounts={linkedAccounts} currentBusinessId={currentBusinessId} />
            )}
            {showClockButton && <ClockButton isClockedIn={isClockedIn} />}
            {showInbox && <Link
              href="/inbox"
              className="relative flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-stone-600 transition-colors hover:bg-stone-100 hover:text-ink-900"
              title="Inbox"
            >
              <ChatCircle size={19} aria-hidden="true" />
              <span className="hidden sm:inline">Inbox</span>
              {liveUnreadMessages > 0 && (
                <span className="badge absolute -right-1 -top-1 h-5 min-w-[1.25rem] justify-center bg-brand-600 px-1 text-[10px] text-white sm:static sm:ml-1">
                  {liveUnreadMessages}
                </span>
              )}
            </Link>}
            <Link
              href="/notifications"
              className="relative flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-stone-600 transition-colors hover:bg-stone-100 hover:text-ink-900"
              title="Notifications"
            >
              <Bell size={19} aria-hidden="true" />
              <span className="hidden sm:inline">Notifications</span>
              {liveUnreadNotifications > 0 && (
                <span className="badge absolute -right-1 -top-1 h-5 min-w-[1.25rem] justify-center bg-brand-600 px-1 text-[10px] text-white sm:static sm:ml-1">
                  {liveUnreadNotifications}
                </span>
              )}
            </Link>
            <Link
              href="/help?product=gemlog-os"
              className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-stone-600 transition-colors hover:bg-stone-100 hover:text-ink-900"
              title="Help"
            >
              <Lifebuoy size={19} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Help</span>
            </Link>
            <Link
              href="/account"
              className="flex cursor-pointer items-center gap-2 rounded-lg py-1 transition-colors hover:bg-stone-100 sm:border-l sm:border-stone-200 sm:pl-3 sm:pr-2"
              title="Your account"
            >
              <span className="avatar h-8 w-8">{initials(staffName)}</span>
              <span className="sr-only text-sm font-medium text-ink-800 sm:not-sr-only">{staffName}</span>
            </Link>
            <LogoutButton logoutAction={logoutAction} />
          </div>
        </header>
        {practice && (
          <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
            <strong className="font-semibold">Practice account.</strong> The people, sales and amounts here are made up.
          </p>
        )}
        {notice && <div className="border-b border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900 print:hidden sm:px-6">{notice}</div>}
        {showPushNudge && !nudgeDismissed && (
          <div className="flex items-center justify-between gap-x-3 border-b border-amber-200 bg-amber-50 px-4 text-sm text-amber-900 print:hidden sm:px-6">
            <span className="min-w-0 py-2">
              <Bell size={15} className="mr-1 inline" aria-hidden="true" />
              {waitingShop
                ? "Turn on notifications on this device, and we'll tell you when something happens in your shop."
                : "Get a message on this device when staff record a sale or an expense."}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Link href="/notifications" className="inline-flex min-h-[44px] items-center px-1 font-medium text-amber-900 underline hover:no-underline">
                Turn on
              </Link>
              <button
                type="button"
                onClick={dismissNudge}
                className="-mr-3 flex h-11 w-11 cursor-pointer items-center justify-center text-amber-700 hover:text-amber-900"
                aria-label="Dismiss"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </span>
          </div>
        )}
        <main className="min-w-0 p-4 sm:p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
