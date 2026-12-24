"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { KEPT_EVENT } from "@/lib/marketSearch";

/** "Kept aside: 3", counting along as pieces are kept and let go on the same page. */
export function KeptLink({ initial, className }: { initial: number; className: string }) {
  const [count, setCount] = useState(initial);
  useEffect(() => setCount(initial), [initial]);
  useEffect(() => {
    const changed = (e: Event) => setCount((e as CustomEvent<number>).detail);
    window.addEventListener(KEPT_EVENT, changed);
    return () => window.removeEventListener(KEPT_EVENT, changed);
  }, []);
  return (
    <Link href="/favourites" className={className}>
      {/* One child: in a flex row the space between two would disappear. */}
      <span>Kept<span className="hidden sm:inline"> aside</span>: {count}</span>
    </Link>
  );
}
