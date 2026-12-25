"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "@/components/icons";
import { KEPT_EVENT, MAX_SAVED, SAVED_COOKIE, parseSaved } from "@/lib/marketSearch";

function readSaved(): string[] {
  const found = document.cookie.split("; ").find((c) => c.startsWith(`${SAVED_COOKIE}=`));
  return parseSaved(found?.slice(SAVED_COOKIE.length + 1));
}

/** "Keep aside", as at a dealer's table: remembered in a cookie on this device, no account needed, and nobody else is told. */
export function SaveButton({ itemId, name, initial, wide = false, refresh = false }: { itemId: string; name: string; initial: boolean; wide?: boolean; refresh?: boolean }) {
  const [saved, setSaved] = useState(initial);
  const router = useRouter();
  // Coming back with the browser's Back button shows an older copy of the page; the cookie is what counts.
  useEffect(() => setSaved(readSaved().includes(itemId)), [itemId]);

  function toggle() {
    const others = readSaved().filter((id) => id !== itemId);
    const next = saved ? others : [itemId, ...others].slice(0, MAX_SAVED);
    document.cookie = `${SAVED_COOKIE}=${next.join(".")}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    setSaved(!saved);
    window.dispatchEvent(new CustomEvent(KEPT_EVENT, { detail: next.length }));
    if (refresh) router.refresh();
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={`Keep aside: ${name}`}
      className={`flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors ${
        wide ? "w-full min-h-[52px] border border-paper-ink px-6 text-base" : "min-h-[44px] px-4 text-[15px]"
      } ${saved ? "bg-paper-ink text-paper-page" : wide ? "bg-paper-field text-paper-ink hover:bg-paper-pale" : "bg-paper-pale text-paper-ink hover:bg-paper-line"}`}
    >
      {saved && <Check size={16} weight="bold" aria-hidden="true" />}
      {saved ? "Kept aside" : "Keep aside"}
    </button>
  );
}
