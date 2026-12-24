import { CurrencyDollar } from "@phosphor-icons/react/dist/ssr";
import { removeOwnRate, saveOwnRate, updateBookCurrency } from "@/app/(app)/settings/actions";
import { CURRENCY_CODES, CURRENCY_NAMES, formatRate, type CurrencyCode } from "@/lib/currency";
import type { RateTable } from "@/lib/rateMath";
import { formatDate } from "@/lib/utils";

const EVERYDAY: CurrencyCode[] = ["USD", "THB", "LKR", "EUR"];

/** Which currency the books are kept in, and what the others are worth. Rates are per one unit of the other currency. */
export function CurrencySettings({ table, locked }: { table: RateTable; locked: boolean }) {
  const others = CURRENCY_CODES.filter((c): c is CurrencyCode => c !== table.book);
  // The gem trade's everyday ones, and any with the owner's own rate; the rest fold away.
  const shown = others.filter((c) => EVERYDAY.includes(c) || table.rates[c]?.source === "own");
  const folded = others.filter((c) => !shown.includes(c));
  return (
    <section className="card" aria-labelledby="currency-settings" id="currency">
      <h2 id="currency-settings" className="section-title mb-1 flex items-center gap-2">
        <CurrencyDollar size={20} className="text-brand-500" aria-hidden="true" />
        Currency and exchange rates
      </h2>
      <p className="mb-4 text-sm text-stone-500">
        Your accounts, totals and reports are kept in one currency. You can still price a stone or record a sale in any of the others.
      </p>

      {locked ? (
        <p className="mb-6 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-700">
          Your accounts are in <strong>{table.book}</strong> ({CURRENCY_NAMES[table.book]}). This can&apos;t change any more, because amounts are already
          recorded in it.
        </p>
      ) : (
        <form action={updateBookCurrency} className="mb-6 space-y-2">
          <label className="label" htmlFor="book-currency">
            Currency of your accounts
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <select id="book-currency" name="currency" className="input sm:w-72" defaultValue={table.book} aria-describedby="book-currency-help">
              {CURRENCY_CODES.map((c) => (
                <option key={c} value={c}>
                  {c} — {CURRENCY_NAMES[c]}
                </option>
              ))}
            </select>
            <button type="submit" className="btn-secondary">
              Save
            </button>
          </div>
          <p id="book-currency-help" className="text-xs text-stone-500">
            Choose before you add stock or sales. After the first one it stays fixed.
          </p>
        </form>
      )}

      <h3 className="text-sm font-medium text-ink-900">Exchange rates</h3>
      <p className="mb-3 mt-1 text-sm text-stone-500">
        {table.day
          ? `Published rates from ${formatDate(table.day)}, updated daily. Type your own to use it instead.`
          : "No published rates have arrived yet. Type the ones you need."}
      </p>
      <ul className="divide-y divide-stone-100 border-y border-stone-100">
        {shown.map((c) => (
          <RateRow key={c} currency={c} table={table} />
        ))}
      </ul>
      {folded.length > 0 && (
        <details className="mt-2">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-brand-700">
            More currencies ({folded.join(", ")})
          </summary>
          <ul className="divide-y divide-stone-100 border-y border-stone-100">
            {folded.map((c) => (
              <RateRow key={c} currency={c} table={table} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function RateRow({ currency: c, table }: { currency: CurrencyCode; table: RateTable }) {
  const known = table.rates[c];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
      <div className="min-w-[9rem] flex-1">
        <p className="text-sm font-medium text-ink-900">{CURRENCY_NAMES[c]}</p>
        <p className="text-xs text-stone-500">
          {known ? `1 ${c} = ${formatRate(known.rate)} ${table.book}${known.source === "own" ? " (your own rate)" : ""}` : "No rate yet"}
        </p>
      </div>
      <form action={saveOwnRate} className="flex items-center gap-2">
        <input type="hidden" name="currency" value={c} />
        <input
          className="input w-32"
          name="rate"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          required
          aria-label={`Your own rate: 1 ${c} in ${table.book}`}
          placeholder={table.book}
          defaultValue={known?.source === "own" ? known.rate : ""}
        />
        <button type="submit" className="btn-secondary min-h-[44px]" aria-label={`Save your own ${c} rate`}>
          Save
        </button>
      </form>
      {known?.source === "own" && (
        <form action={removeOwnRate}>
          <input type="hidden" name="currency" value={c} />
          <button type="submit" className="min-h-[44px] text-sm font-medium text-brand-700 hover:underline" aria-label={`Use the published ${c} rate`}>
            Use the published rate
          </button>
        </form>
      )}
    </li>
  );
}
