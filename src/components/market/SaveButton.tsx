"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Heart } from "@/components/icons";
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

  if (!wide)
    return (
      <button type="button" onClick={toggle} aria-pressed={saved} aria-label={`Keep aside: ${name}`} title={saved ? "Kept aside" : "Keep aside"} className="group/heart absolute right-0.5 top-0.5 grid h-11 w-11 place-items-center rounded-full text-white">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#080b11cc] transition-colors group-hover/heart:bg-black">
          <Heart size={18} weight={saved ? "fill" : "regular"} aria-hidden="true" />
        </span>
      </button>
    );
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={`Keep aside: ${name}`}
      className={`flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap w-full min-h-[52px] rounded-lg border border-paper-ink px-6 text-base font-semibold transition-colors ${saved ? "bg-paper-ink text-paper-page" : "bg-paper-field text-paper-ink hover:bg-paper-pale"}`}
    >
      {saved && <Check size={16} weight="bold" aria-hidden="true" />}
      {saved ? "Kept aside" : "Keep aside"}
    </button>
  );
}
