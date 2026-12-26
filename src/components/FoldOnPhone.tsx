"use client";

import { useId, useState, type ReactNode } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";

/** A search with dates: one button on a phone, so the list below is on the first screen. Always open on wider screens. */
export function FoldOnPhone({ label, open: startOpen, children }: { label: string; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} className="btn-secondary min-h-[44px] w-full sm:hidden">
        <MagnifyingGlass size={16} aria-hidden="true" />
        {open ? "Close search" : label}
      </button>
      <div id={id} className={open ? "" : "hidden sm:block"}>
        {children}
      </div>
    </div>
  );
}
