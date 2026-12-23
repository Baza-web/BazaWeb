"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { QrCode } from "@/components/icons";

/**
 * The inventory table already has one tick box per row (it decides which
 * rows the "Print" report includes — see PrintButton). Label printing reuses
 * those same boxes rather than adding a second column of them: one
 * selection, two things you can do with it. These two controls read the
 * boxes straight from the table, so the rows themselves stay server-rendered.
 */
function rowBoxes(tableSelector: string) {
  return Array.from(document.querySelectorAll<HTMLInputElement>(`${tableSelector} [data-print-checkbox][data-item-id]`));
}

function useSelection(tableSelector: string) {
  const [state, setState] = useState({ total: 0, checked: 0 });
  useEffect(() => {
    const table = document.querySelector(tableSelector);
    const recount = () => {
      const boxes = rowBoxes(tableSelector);
      setState({ total: boxes.length, checked: boxes.filter((b) => b.checked).length });
    };
    recount();
    table?.addEventListener("change", recount);
    return () => table?.removeEventListener("change", recount);
  }, [tableSelector]);
  return state;
}

/** Header tick box: ticks or clears every row at once. Shows a dash when only some rows are ticked. */
export function SelectAllRowsCheckbox({ tableSelector }: { tableSelector: string }) {
  const { total, checked } = useSelection(tableSelector);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = checked > 0 && checked < total;
  }, [checked, total]);

  return (
    <input
      ref={ref}
      type="checkbox"
      className="h-4 w-4 rounded border-stone-300"
      aria-label={checked === total ? "Untick all items" : "Tick all items"}
      checked={total > 0 && checked === total}
      disabled={total === 0}
      onChange={(e) => {
        for (const box of rowBoxes(tableSelector)) {
          box.checked = e.target.checked;
        }
        // One bubbling event so every listener (this component and the Print labels button) recounts.
        ref.current?.closest("table")?.dispatchEvent(new Event("change", { bubbles: true }));
      }}
    />
  );
}

export function PrintLabelsButton({ tableSelector }: { tableSelector: string }) {
  const router = useRouter();
  const { checked } = useSelection(tableSelector);

  return (
    <button
      type="button"
      className="btn-secondary print:hidden"
      disabled={checked === 0}
      title={checked === 0 ? "Tick at least one item in the table first" : undefined}
      onClick={() => {
        const ids = rowBoxes(tableSelector)
          .filter((b) => b.checked)
          .map((b) => b.dataset.itemId)
          .filter(Boolean);
        router.push(`/inventory/labels?ids=${ids.join(",")}`);
      }}
    >
      <QrCode size={16} aria-hidden="true" />
      Print labels ({checked})
    </button>
  );
}
