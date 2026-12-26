"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * Buttons or filters that take the whole first screen of a phone stay behind
 * one button there. From 640px up they are simply on the page, as if this
 * weren't here. Goes straight inside a wrapping flex row: the button keeps its
 * place, the opened part takes a line of its own under it.
 *
 * `picks`: while it is open, the rows of the list show their tick boxes (globals.css, .phone-rows).
 */
export function PhoneFold({ label, count = 0, picks = false, className = "", children }: { label: string; /** How many filters are on: a number on the button. */ count?: number; picks?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="btn-secondary min-h-[44px] shrink-0 aria-expanded:border-ink-950 sm:hidden print:hidden">
        {label}
        {count > 0 && <span className="badge bg-brand-600 !px-2 text-white">{count}</span>}
      </button>
      <div id={id} data-picks={picks && open ? "" : undefined} className={`order-last w-full sm:order-none sm:contents ${open ? "" : "max-sm:hidden"} ${className}`}>
        {children}
      </div>
    </>
  );
}
