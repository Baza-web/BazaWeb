import Link from "next/link";
import { SlidersHorizontal, X } from "@/components/icons";
import type { CurrencyCode } from "@/lib/currency";
import { MARKET_SORTS, marketHref, type MarketQuery } from "@/lib/marketSearch";

/** Plain forms and links: works before any script has loaded, and the result has an address that can be shared. */
export function MarketFilters({ base, query, currency }: { base: string; query: MarketQuery; currency: CurrencyCode }) {
  const active: { label: string; without: Partial<MarketQuery> }[] = [
    ...(query.q ? [{ label: `“${query.q}”`, without: { q: "" } }] : []),
    ...(query.category ? [{ label: query.category.label, without: { category: null } }] : []),
    ...(query.certified ? [{ label: "With a lab certificate", without: { certified: false } }] : []),
    ...(query.min ? [{ label: `From ${currency} ${query.min.toLocaleString("en-US")}`, without: { min: null } }] : []),
    ...(query.max ? [{ label: `Up to ${currency} ${query.max.toLocaleString("en-US")}`, without: { max: null } }] : []),
  ];
  const box = "h-11 w-full rounded-lg border border-stone-400 bg-white px-3 text-base text-ink-900 focus:border-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-500/40";
  return (
    <div className="min-w-0 flex-1">
      <details className="group">
        <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-full border border-ink-900 px-5 text-sm font-semibold hover:bg-stone-100 [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal size={18} aria-hidden="true" />
          Filter and sort
        </summary>
        <form action={base} className="mt-3 grid max-w-3xl gap-4 rounded-2xl border border-stone-200 p-4 sm:grid-cols-2">
          {query.q && <input type="hidden" name="q" value={query.q} />}
          {query.category && <input type="hidden" name="category" value={query.category.slug} />}
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-semibold">Price in {currency}</legend>
            <div className="flex items-center gap-2">
              <input name="min" inputMode="decimal" defaultValue={query.min ?? ""} placeholder="From" aria-label={`Lowest price in ${currency}`} className={box} />
              <input name="max" inputMode="decimal" defaultValue={query.max ?? ""} placeholder="To" aria-label={`Highest price in ${currency}`} className={box} />
            </div>
          </fieldset>
          <label className="block text-sm font-semibold">
            <span className="mb-1 block">Sort by</span>
            <select name="sort" defaultValue={query.sort} className={`${box} font-normal`}>
              {MARKET_SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" name="certified" value="1" defaultChecked={query.certified} className="h-5 w-5 rounded border-stone-400 accent-brand-600" />
            Only with a lab certificate
          </label>
          <button type="submit" className="min-h-[44px] rounded-full bg-ink-900 px-6 text-sm font-semibold text-white hover:bg-ink-800">Show results</button>
        </form>
      </details>
      {active.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Filters in use">
          {active.map((f) => (
            <li key={f.label}>
              <Link href={marketHref(base, query, f.without)} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-stone-100 px-4 text-sm hover:bg-stone-200">
                <span className="[overflow-wrap:anywhere]">{f.label}</span>
                <X size={14} aria-hidden="true" />
                <span className="sr-only">(remove)</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
