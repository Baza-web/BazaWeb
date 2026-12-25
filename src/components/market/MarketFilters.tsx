import Link from "next/link";
import { SlidersHorizontal, X } from "@/components/icons";
import type { CurrencyCode } from "@/lib/currency";
import { colourLabel, colourParam } from "@/lib/gemColour";
import { MARKET_SORTS, WEIGHTS, marketHref, type MarketQuery } from "@/lib/marketSearch";
import { FIELD, PRIMARY, SECONDARY } from "./look";

/** Plain forms and links: works before any script has loaded, and the result has an address that can be shared. */
export function MarketFilters({ base, query, currency }: { base: string; query: MarketQuery; currency: CurrencyCode }) {
  const active: { label: string; without: Partial<MarketQuery> }[] = [
    ...(query.q ? [{ label: `“${query.q}”`, without: { q: "" } }] : []),
    ...(query.category ? [{ label: query.category.label, without: { category: null } }] : []),
    ...(query.colour ? [{ label: `Near ${colourLabel(query.colour).toLowerCase()}`, without: { colour: null } }] : []),
    ...(query.weight ? [{ label: `Weight ${query.weight.label}`, without: { weight: null } }] : []),
    ...(query.untreated ? [{ label: "Stated as not treated", without: { untreated: false } }] : []),
    ...(query.certified ? [{ label: "With a lab certificate", without: { certified: false } }] : []),
    ...(query.min ? [{ label: `From ${currency} ${query.min.toLocaleString("en-US")}`, without: { min: null } }] : []),
    ...(query.max ? [{ label: `Up to ${currency} ${query.max.toLocaleString("en-US")}`, without: { max: null } }] : []),
  ];
  return (
    <div className="min-w-0 grow basis-full sm:basis-0">
      <details className="group">
        <summary className={`${SECONDARY} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <SlidersHorizontal size={18} aria-hidden="true" />
          Filter and sort
        </summary>
        <form action={base} className="mt-3 grid max-w-3xl gap-4 rounded-3xl border border-paper-line p-5 sm:grid-cols-2">
          {query.q && <input type="hidden" name="q" value={query.q} />}
          {query.category && <input type="hidden" name="category" value={query.category.slug} />}
          {query.colour && <input type="hidden" name="colour" value={colourParam(query.colour)} />}
          {query.all && <input type="hidden" name="all" value="1" />}
          <label className="block text-sm font-semibold">
            <span className="mb-1 block">Weight</span>
            <select name="weight" defaultValue={query.weight?.value ?? ""} className={`${FIELD} font-normal`}>
              <option value="">Any weight</option>
              {WEIGHTS.map((w) => (
                <option key={w.value} value={w.value}>{w.label}</option>
              ))}
            </select>
          </label>
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-semibold">Price in {currency}</legend>
            <div className="flex items-center gap-2">
              <input name="min" inputMode="decimal" defaultValue={query.min ?? ""} placeholder="From" aria-label={`Lowest price in ${currency}`} className={FIELD} />
              <input name="max" inputMode="decimal" defaultValue={query.max ?? ""} placeholder="To" aria-label={`Highest price in ${currency}`} className={FIELD} />
            </div>
          </fieldset>
          <label className="block text-sm font-semibold">
            <span className="mb-1 block">Sort by</span>
            <select name="sort" defaultValue={query.sort} className={`${FIELD} font-normal`}>
              {MARKET_SORTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px]">
            <input type="checkbox" name="untreated" value="1" defaultChecked={query.untreated} className="h-5 w-5 accent-paper-blue" />
            Only stated as not treated
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px]">
            <input type="checkbox" name="certified" value="1" defaultChecked={query.certified} className="h-5 w-5 accent-paper-blue" />
            Only with a lab certificate
          </label>
          <button type="submit" className={PRIMARY}>Show results</button>
        </form>
      </details>
      {active.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Filters in use">
          {active.map((f) => (
            <li key={f.label}>
              <Link href={marketHref(base, query, f.without)} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-paper-pale px-4 text-[15px] hover:bg-paper-line">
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
