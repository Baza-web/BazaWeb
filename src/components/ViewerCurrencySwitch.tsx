"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CURRENCY_CODES, CURRENCY_NAMES, type CurrencyCode } from "@/lib/currency";
import { setViewerCurrency } from "@/lib/viewerCurrencyAction";

/** "Show prices in": first guessed from the visitor's country, theirs to change, remembered on this device. */
export function ViewerCurrencySwitch({ current }: { current: CurrencyCode }) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex min-w-0 max-w-full items-center gap-2 text-[15px]">
      <label htmlFor={id} className="shrink-0 whitespace-nowrap text-paper-muted">
        Show prices in
      </label>
      <select
        id={id}
        value={current}
        disabled={pending}
        onChange={(e) => {
          const data = new FormData();
          data.set("currency", e.target.value);
          startTransition(async () => {
            await setViewerCurrency(data);
            router.refresh();
          });
        }}
        className="min-h-[44px] min-w-0 rounded-lg border border-paper-line bg-paper-field px-3 text-base text-paper-ink"
      >
        {CURRENCY_CODES.map((c) => (
          <option key={c} value={c}>
            {c} — {CURRENCY_NAMES[c]}
          </option>
        ))}
      </select>
    </div>
  );
}
