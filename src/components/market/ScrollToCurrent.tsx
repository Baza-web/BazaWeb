"use client";

import { useEffect, useRef } from "react";

/** A row wider than a phone, opened where the chosen thing is instead of at its left end. */
export function ScrollToCurrent({ children, className, label }: { children: React.ReactNode; className: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const now = box.current?.querySelector<HTMLElement>("[aria-current]");
    if (now && box.current) box.current.scrollLeft = now.offsetLeft - (box.current.clientWidth - now.offsetWidth) / 2;
  });
  return (
    <div ref={box} role="region" aria-label={label} tabIndex={0} className={className}>
      {children}
    </div>
  );
}
