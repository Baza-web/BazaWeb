"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CURRENCY_CODES, CURRENCY_NAMES, type CurrencyCode } from "@/lib/currency";
import { setViewerCurrency } from "@/lib/viewerCurrencyAction";

/** "Show prices in": first guessed from the visitor's country, theirs to change, remembered on this device. On a phone only the code has room. Leave it out when no rates are known: prices then stay in the shop's own currency. */
export function ViewerCurrencySwitch({ current }: { current: CurrencyCode }) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex min-w-0 max-w-full items-center gap-2 text-[15px]">
      <label htmlFor={id} className="sr-only shrink-0 whitespace-nowrap text-paper-muted sm:not-sr-only">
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
        className="min-h-[44px] w-[5rem] min-w-0 rounded-lg border border-paper-line bg-paper-field px-3 text-base text-paper-ink sm:w-auto"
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
