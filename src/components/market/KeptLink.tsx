"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Heart } from "@/components/icons";
import { KEPT_EVENT } from "@/lib/marketSearch";

/** The heart of the pieces, with how many are saved, counting along on the same page. */
export function KeptLink({ initial, className }: { initial: number; className: string }) {
  const [count, setCount] = useState(initial);
  useEffect(() => setCount(initial), [initial]);
  useEffect(() => {
    const changed = (e: Event) => setCount((e as CustomEvent<number>).detail);
    window.addEventListener(KEPT_EVENT, changed);
    return () => window.removeEventListener(KEPT_EVENT, changed);
  }, []);
  return (
    <Link href="/favourites" className={`${className} min-w-[44px] justify-center gap-1.5`} aria-label={count === 0 ? "Saved pieces, none yet" : `Saved pieces: ${count}`}>
      <Heart size={22} weight={count > 0 ? "fill" : "regular"} aria-hidden="true" />
      {/* On a phone the heart says it: the word would push the header onto a second line. */}
      <span className="hidden sm:inline">Saved</span>
      {count > 0 && <span>{count}</span>}
    </Link>
  );
}
