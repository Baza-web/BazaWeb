"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CURRENCY_CODES, CURRENCY_NAMES, type CurrencyCode } from "@/lib/currency";
import { setViewerCurrency } from "@/lib/viewerCurrencyAction";

/** "Show prices in": first guessed from the visitor's country, theirs to change, remembered on this device. */
export function ViewerCurrencySwitch({ current, tone = "light" }: { current: CurrencyCode; tone?: "light" | "dark" }) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex items-center gap-2 text-sm">
      <label htmlFor={id} className={tone === "dark" ? "text-ink-300" : "text-stone-600"}>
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
        className={`min-h-[44px] rounded-lg border px-3 text-base sm:text-sm ${
          tone === "dark" ? "border-white/25 bg-ink-900 text-white" : "border-stone-300 bg-white text-ink-900"
        }`}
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
