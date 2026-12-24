import { CaretDown, Coins } from "@phosphor-icons/react/dist/ssr";
import type { ActiveSession } from "@/lib/auth";
import { CURRENCY_CODES, CURRENCY_NAMES, formatRate, type CurrencyCode, type MetalCode } from "@/lib/currency";
import { todaysPrices } from "@/lib/exchangeRates";
import type { MetalPrice } from "@/lib/rateMath";
import { formatDate, formatMoney } from "@/lib/utils";
import { RateChange } from "./RateChange";

const EVERYDAY: CurrencyCode[] = ["USD", "THB", "LKR", "EUR"];
const METALS: { code: MetalCode; name: string; purities: { label: string; part: number }[] }[] = [
  {
    code: "XAU",
    name: "Gold",
    purities: [
      { label: "24K", part: 1 },
      { label: "22K", part: 22 / 24 },
      { label: "18K", part: 18 / 24 },
    ],
  },
  {
    code: "XAG",
    name: "Silver",
    purities: [
      { label: "Pure", part: 1 },
      { label: "925", part: 0.925 },
    ],
  },
];
const OLD_AFTER_DAYS = 4;

/** Gold, silver and the everyday currencies in the shop's own currency. Public market prices, so every signed-in role sees them. */
export async function TodaysPrices({ session }: { session: ActiveSession }) {
  const { table, metals } = await todaysPrices(session.businessId, session.currency);
  const currencies = CURRENCY_CODES.filter((c) => table.rates[c] && (EVERYDAY.includes(c) || table.rates[c]!.source === "own"));
  const shown = METALS.filter((m) => metals[m.code]);
  if (!shown.length && !currencies.length) return null;
  const { XAU: gold } = metals;
  const inBook = (amount: number) => formatMoney(amount, table.book);
  const daysOld = table.day ? Math.floor((Date.now() - table.day.getTime()) / 86_400_000) : 0;

  return (
    <section className="card scroll-mt-20" aria-labelledby="todays-prices" id="prices">
      <details className="group">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
          <Coins size={20} className="shrink-0 text-brand-500" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <h2 id="todays-prices" className="section-title">
              Today&apos;s prices
            </h2>
            {daysOld >= OLD_AFTER_DAYS ? (
              <span className="block text-sm font-medium text-amber-800 group-open:hidden">{daysOld} days old. Check before you quote.</span>
            ) : (
              gold && <span className="block text-sm tabular-nums text-stone-600 group-open:hidden">24K gold {inBook(gold.perGram)} a gram</span>
            )}
          </span>
          <CaretDown size={18} aria-hidden="true" className="shrink-0 text-stone-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        {table.day && (
          <p className="mt-1 text-sm text-stone-600">
            Published {formatDate(table.day)}.{table.previousDay && ` Arrows show the change since ${formatDate(table.previousDay)}.`}
          </p>
        )}
        {daysOld >= OLD_AFTER_DAYS && (
          <p role="status" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
            These prices are {daysOld} days old, because new ones have not arrived. Check before you quote.
          </p>
        )}
        <div className="mt-4 grid gap-x-10 gap-y-6 lg:grid-cols-2">
          {shown.length > 0 && (
            <div>
              <table className="w-full text-sm tabular-nums text-ink-900">
                <caption className="sr-only">Gold and silver prices in {table.book}</caption>
                <thead>
                  <tr className="text-xs text-stone-600">
                    <th scope="col" className="pb-1 text-left font-medium">
                      In {table.book}
                    </th>
                    <th scope="col" className="pb-1 text-right font-medium">
                      1 gram
                    </th>
                    <th scope="col" className="pb-1 text-right font-medium">
                      8 grams
                    </th>
                  </tr>
                </thead>
                {shown.map((m) => (
                  <MetalRows key={m.code} name={m.name} purities={m.purities} price={metals[m.code]!} book={table.book} />
                ))}
              </table>
              <p className="mt-2 text-xs text-stone-600">
                World market prices of the metal alone. Local shop prices also include duty, making and profit.
                {table.rates.USD?.source === "own" && " Worked out with your own dollar rate."}
              </p>
            </div>
          )}
          {currencies.length > 0 && (
            <div>
              <h3 className="pb-1 text-xs font-medium text-stone-600">Currencies</h3>
              <ul className="divide-y divide-stone-100 border-t border-stone-200 text-sm text-ink-900">
                {currencies.map((c) => {
                  const r = table.rates[c]!;
                  return (
                    <li key={c} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                      <span>{CURRENCY_NAMES[c]}</span>
                      <span className="flex items-baseline gap-2 tabular-nums">
                        <span className="text-xs text-stone-600">{r.source === "own" ? "your own rate" : r.change !== undefined && <RateChange value={r.change} />}</span>
                        <span className="whitespace-nowrap font-medium">
                          1 {c} = {formatRate(r.rate)} {table.book}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </details>
    </section>
  );
}

function MetalRows({ name, purities, price, book }: { name: string; purities: { label: string; part: number }[]; price: MetalPrice; book: CurrencyCode }) {
  const money = (amount: number) => formatMoney(amount, book).replace(book, "").trim();
  return (
    <tbody>
      <tr className="border-t border-stone-200">
        <th scope="rowgroup" colSpan={3} className="pt-2 text-left font-semibold">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="flex items-baseline gap-2">
              {name}
              {price.change !== undefined && (
                <span className="text-xs font-normal text-stone-600">
                  <RateChange value={price.change} />
                </span>
              )}
            </span>
            <span className="text-xs font-normal text-stone-600">{formatMoney(price.usdPerOunce, "USD")} an ounce</span>
          </span>
        </th>
      </tr>
      {purities.map((p) => (
        <tr key={p.label}>
          <th scope="row" className="py-1 text-left font-normal">
            {p.label}
          </th>
          <td className="py-1 text-right font-medium">{money(price.perGram * p.part)}</td>
          <td className="py-1 text-right font-medium">{money(price.perGram * p.part * 8)}</td>
        </tr>
      ))}
    </tbody>
  );
}
