"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "@/components/icons";
import { MAX_SAVED, SAVED_COOKIE, parseSaved } from "@/lib/marketSearch";

function readSaved(): string[] {
  const found = document.cookie.split("; ").find((c) => c.startsWith(`${SAVED_COOKIE}=`));
  return parseSaved(found?.slice(SAVED_COOKIE.length + 1));
}

/** The heart: remembered in a cookie on this device, no account needed, and nobody else is told. */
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
    if (refresh) router.refresh();
  }

  const icon = <Heart size={wide ? 20 : 18} weight={saved ? "fill" : "regular"} className={saved ? "text-red-700" : ""} aria-hidden="true" />;
  return wide ? (
    <button type="button" onClick={toggle} aria-pressed={saved} className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold text-ink-900 hover:bg-stone-100">
      {icon}
      {saved ? "In your favourites" : "Add to favourites"}
    </button>
  ) : (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={`Favourite: ${name}`}
      className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-ink-900 shadow-card transition hover:scale-105"
    >
      {icon}
    </button>
  );
}
