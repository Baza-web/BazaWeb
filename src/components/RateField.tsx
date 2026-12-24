"use client";

import { useId } from "react";
import { formatRate, isUsableRate, type CurrencyCode } from "@/lib/currency";
import { rateLooksWrong } from "@/lib/saleMoney";

export type KnownRates = Partial<Record<CurrencyCode, number>>;

/** "1 USD = 333.5 LKR": filled in with the day's rate, open to change, and asks again when the figure is far off. */
export function RateField({
  currency,
  book,
  known,
  ratesFrom,
  value,
  onChange,
}: {
  currency: CurrencyCode;
  book: CurrencyCode;
  known: number | undefined;
  /** When the published rates are from, already written out. */
  ratesFrom: string | null;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const typed = Number(value);
  const odd = isUsableRate(typed) && rateLooksWrong(typed, known);
  return (
    <div>
      <label className="label" htmlFor={id}>
        Exchange rate: 1 {currency} in {book}
      </label>
      <input
        id={id}
        name="exchangeRate"
        className="input"
        type="number"
        inputMode="decimal"
        step="any"
        min="0"
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-help`}
      />
      <p id={`${id}-help`} className="mt-1 text-xs text-stone-500">
        {known
          ? `Known rate: ${formatRate(known)}${ratesFrom ? ` (${ratesFrom})` : ""}. Change it if you agreed another one.`
          : `No rate is known for ${currency}. Type the one you agreed.`}
      </p>
      {odd && (
        <label className="mt-2 flex min-h-[44px] items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <input type="checkbox" name="rateConfirmed" className="h-5 w-5 shrink-0" />
          This is far from the known rate. Tick if {formatRate(typed)} is right.
        </label>
      )}
    </div>
  );
}
