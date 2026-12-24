"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle, X } from "@phosphor-icons/react";
import { createBoothSale } from "@/app/(app)/sales/actions";
import { CameraScan, type ScanAnswer } from "@/components/CameraScan";
import { useCurrency } from "@/components/CurrencyProvider";
import { RateField, type KnownRates } from "@/components/RateField";
import { matchScan } from "@/lib/boothMath";
import { CURRENCY_CODES, CURRENCY_NAMES, isUsableRate, roundMoney, type CurrencyCode, type Price } from "@/lib/currency";
import { ownPriceIn, saleMoney } from "@/lib/saleMoney";
import { formatMoney } from "@/lib/utils";

export type SellableStone = { id: string; sku: string; name: string; line: string; codes: string[]; price: Price; sellingPrice: number; quantity: number };

/** price is what was typed for this sale; null follows the stone's own price. */
type Line = { id: string; quantity: number; price: string | null };
type Sold = { saleId: string; invoiceNumber: string; charged: string };

const PAYMENT = [
  ["CASH", "Cash"],
  ["CARD", "Card"],
  ["BANK_TRANSFER", "Bank transfer"],
  ["MOBILE_MONEY", "Mobile money or QR pay"],
  ["OTHER", "Other"],
] as const;

export function BoothSell(props: {
  boothId: string;
  boothCurrency: CurrencyCode;
  stones: SellableStone[];
  customers: { id: string; name: string }[];
  taxRates: { id: string; name: string; rate: number }[];
  rates: KnownRates;
  ratesFrom: string | null;
}) {
  const [sold, setSold] = useState<Sold | null>(null);
  // Counts up with every sale: as the form's key, it gives the next customer an empty one.
  const [customer, setCustomer] = useState(1);
  return (
    <div className="space-y-4">
      {sold && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900">
          <p className="flex items-start gap-2 font-medium">
            <CheckCircle size={20} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Sold for {sold.charged}. Ready for the next customer.
            </span>
          </p>
          <Link href={`/sales/${sold.saleId}`} className="ml-7 inline-flex min-h-[44px] items-center text-sm font-medium underline">
            Open invoice {sold.invoiceNumber}
          </Link>
        </div>
      )}
      <SellForm
        key={customer}
        {...props}
        onSold={(sale) => {
          setSold(sale);
          setCustomer((n) => n + 1);
        }}
        onFirstStone={() => setSold(null)}
      />
    </div>
  );
}

function SellForm({
  boothId,
  boothCurrency,
  stones,
  customers,
  taxRates,
  rates,
  ratesFrom,
  onSold,
  onFirstStone,
}: Parameters<typeof BoothSell>[0] & { onSold: (sold: Sold) => void; onFirstStone: () => void }) {
  const router = useRouter();
  const book = useCurrency();
  const [currency, setCurrency] = useState<CurrencyCode>(boothCurrency);
  const [rateText, setRateText] = useState(boothCurrency === book ? "" : String(rates[boothCurrency] ?? ""));
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<ScanAnswer | null>(null);
  const [buyer, setBuyer] = useState<"none" | "known" | "new">("none");
  const [taxRateId, setTaxRateId] = useState("");
  const [paidInFull, setPaidInFull] = useState(true);
  const [paidText, setPaidText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  const foreign = currency !== book;
  const rate = foreign ? Number(rateText) : 1;
  const priced = lines.map((line) => {
    const stone = stones.find((s) => s.id === line.id)!;
    return { ...line, stone, priceEach: line.price === null ? ownPriceIn(stone, currency, rate, book) : Number(line.price) || 0 };
  });
  const money = saleMoney({
    lines: priced,
    discount: 0,
    taxPercent: taxRates.find((t) => t.id === taxRateId)?.rate ?? 0,
    tax: 0,
    paid: 0,
    currency,
    book,
    rate: isUsableRate(rate) ? rate : 0,
  });
  const total = money.charged.total;

  function add(stone: SellableStone): ScanAnswer {
    onFirstStone();
    const again = lines.some((l) => l.id === stone.id);
    if (!again) setLines((prev) => (prev.some((l) => l.id === stone.id) ? prev : [...prev, { id: stone.id, quantity: 1, price: null }]));
    return { ok: true, message: `${stone.sku} ${stone.name}: ${again ? "already in this sale" : "added"}.` };
  }

  function scan(raw: string): ScanAnswer {
    const stone = matchScan(raw, stones);
    const answer = stone ? add(stone) : { ok: false, message: "This label isn't one of the stones at this booth." };
    setNotice(answer);
    return answer;
  }

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length === 0 ? [] : stones.filter((s) => !lines.some((l) => l.id === s.id) && words.every((w) => `${s.sku} ${s.name} ${s.line}`.toLowerCase().includes(w)));

  function typed(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault(); // Enter finds a stone here; it must never record the sale
    if (!query.trim()) return;
    if (scan(query).ok) setQuery("");
  }

  /** Typed prices are carried over at the two rates; the others follow by themselves. */
  function changeCurrency(next: CurrencyCode) {
    const nextRate = next === book ? 1 : (rates[next] ?? NaN);
    const factor = rate / nextRate;
    setLines((prev) => prev.map((l) => (l.price === null ? l : { ...l, price: Number.isFinite(factor) ? String(roundMoney(Number(l.price) * factor, next)) : null })));
    setPaidText("");
    setCurrency(next);
    setRateText(next === book ? "" : String(rates[next] ?? ""));
  }

  const update = (id: string, change: Partial<Line>) => setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...change } : l)));

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("itemsJson", JSON.stringify(priced.map((l) => ({ inventoryItemId: l.id, quantity: l.quantity, priceEach: l.priceEach }))));
    data.set("amountPaid", String(paidInFull ? total : Number(paidText) || 0));
    setError(null);
    startSaving(async () => {
      try {
        const result = await createBoothSale(boothId, data);
        if ("error" in result) return setError(result.error);
        onSold(result);
        window.scrollTo({ top: 0 });
        router.refresh();
      } catch {
        // The answer may have been lost after the sale was saved, so never just say "try again".
        setError("No answer from the server. Open the booth page and look under \u201cSold\u201d before you record this sale again.");
      }
    });
  }

  const field = "input min-h-[44px] text-base";
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <section className="card space-y-3" aria-label="Stones in this sale">
        <CameraScan onScan={scan} label="Scan a label" className="btn-primary min-h-[48px] w-full text-base" />
        <div>
          <label className="label" htmlFor="sell-find">
            Or type a stock number, name or colour
          </label>
          <input
            id="sell-find"
            className={field}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setNotice(null);
            }}
            onKeyDown={typed}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
          />
        </div>
        {notice && (
          <p role="status" className={`text-sm font-medium ${notice.ok ? "text-emerald-800" : "text-amber-800"}`}>
            {notice.message}
          </p>
        )}
        {words.length > 0 && (
          <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {found.slice(0, 8).map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-stone-50"
                  onClick={() => {
                    setNotice(add(s));
                    setQuery("");
                  }}
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-ink-900">{s.name}</span>
                    <span className="block text-sm text-stone-600">
                      {s.sku}
                      {s.line && ` · ${s.line}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-medium text-brand-700">Add</span>
                </button>
              </li>
            ))}
            {found.length === 0 && <li className="px-3 py-3 text-sm text-stone-600">No other stone at this booth matches.</li>}
            {found.length > 8 && <li className="px-3 py-3 text-sm text-stone-600">{found.length - 8} more. Type a little more to narrow it down.</li>}
          </ul>
        )}

        {priced.length > 0 && (
          <ul className="space-y-3 border-t border-stone-100 pt-3">
            {priced.map((l) => (
              <li key={l.id} className="rounded-lg border border-stone-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-900">{l.stone.name}</p>
                    <p className="text-sm text-stone-600">
                      {l.stone.sku}
                      {l.stone.line && ` · ${l.stone.line}`}
                    </p>
                    <p className="text-sm text-stone-600">Asking {formatMoney(l.stone.price.amount, l.stone.price.currency)}</p>
                  </div>
                  <button type="button" className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100" aria-label={`Remove ${l.stone.sku}`} onClick={() => setLines((prev) => prev.filter((x) => x.id !== l.id))}>
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2 flex gap-3">
                  {l.stone.quantity > 1 && (
                    <div className="w-24">
                      <label className="label" htmlFor={`qty-${l.id}`}>
                        Pieces
                      </label>
                      <input id={`qty-${l.id}`} type="number" inputMode="numeric" min={1} max={l.stone.quantity} required className={field} value={l.quantity || ""} onChange={(e) => update(l.id, { quantity: Math.floor(Number(e.target.value)) })} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <label className="label" htmlFor={`price-${l.id}`}>
                      Price{l.stone.quantity > 1 ? " each" : ""} in {currency}
                    </label>
                    <input
                      id={`price-${l.id}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      required
                      className={`${field} text-lg font-semibold tabular-nums`}
                      value={l.price ?? (l.priceEach || "")}
                      onChange={(e) => update(l.id, { price: e.target.value })}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid grid-cols-1 gap-4 sm:grid-cols-2" aria-label="Payment and buyer">
        <div>
          <label className="label" htmlFor="sell-currency">
            Customer pays in
          </label>
          <select id="sell-currency" name="currency" className={field} value={currency} onChange={(e) => changeCurrency(e.target.value as CurrencyCode)}>
            {[boothCurrency, ...CURRENCY_CODES.filter((c) => c !== boothCurrency)].map((c) => (
              <option key={c} value={c}>
                {c} — {CURRENCY_NAMES[c]}
              </option>
            ))}
          </select>
        </div>
        {foreign && <RateField currency={currency} book={book} known={rates[currency]} ratesFrom={ratesFrom} value={rateText} onChange={setRateText} />}
        <div>
          <label className="label" htmlFor="sell-method">
            Paid by
          </label>
          <select id="sell-method" name="paymentMethod" className={field} defaultValue="CASH">
            {PAYMENT.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </div>
        {taxRates.length > 0 && (
          <div>
            <label className="label" htmlFor="sell-tax">
              Tax
            </label>
            <select id="sell-tax" name="taxRateId" className={field} value={taxRateId} onChange={(e) => setTaxRateId(e.target.value)}>
              <option value="">No tax</option>
              {taxRates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="flex min-h-[44px] items-center gap-3 text-base">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={paidInFull} onChange={(e) => setPaidInFull(e.target.checked)} />
            Paid in full now
          </label>
          {!paidInFull && (
            <div className="mt-1">
              <label className="label" htmlFor="sell-paid">
                Paid now, in {currency}
              </label>
              <input id="sell-paid" type="number" inputMode="decimal" min={0} max={total} step="any" required className={field} value={paidText} onChange={(e) => setPaidText(e.target.value)} aria-describedby="sell-paid-help" />
              <p id="sell-paid-help" className="mt-1 text-xs text-stone-600">
                The rest stays open on the invoice. Type 0 if nothing was paid yet.
              </p>
            </div>
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="sell-buyer">
            Buyer
          </label>
          <select id="sell-buyer" className={field} value={buyer} onChange={(e) => setBuyer(e.target.value as typeof buyer)}>
            <option value="none">Walk-in, no name</option>
            <option value="new">New buyer: name and phone</option>
            {customers.length > 0 && <option value="known">Someone in my customer list</option>}
          </select>
        </div>
        {buyer === "known" && (
          <div className="sm:col-span-2">
            <label className="label" htmlFor="sell-customer">
              Customer
            </label>
            <select id="sell-customer" name="customerId" className={field} required defaultValue="">
              <option value="" disabled>
                Choose a customer
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {buyer === "new" && (
          <>
            <div>
              <label className="label" htmlFor="sell-name">
                Name or company
              </label>
              <input id="sell-name" name="newCustomerName" className={field} required minLength={2} maxLength={120} autoComplete="off" />
            </div>
            <div>
              <label className="label" htmlFor="sell-phone">
                Phone or WhatsApp (optional)
              </label>
              <input id="sell-phone" name="newCustomerPhone" type="tel" className={field} maxLength={40} autoComplete="off" />
            </div>
          </>
        )}
      </section>

      <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-stone-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:mx-0 sm:rounded-xl sm:border">
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm text-stone-600">
            {lines.length === 0 ? "No stones yet" : `${lines.length} ${lines.length === 1 ? "stone" : "stones"}`}
            {money.charged.tax > 0 && `, with ${formatMoney(money.charged.tax, currency)} tax`}
          </p>
          <div className="text-right">
            <p className="text-xl font-semibold tabular-nums text-ink-900">{formatMoney(total, currency)}</p>
            {foreign && isUsableRate(rate) && total > 0 && <p className="text-xs text-stone-600">{formatMoney(money.books.total, book)} in your books</p>}
          </div>
        </div>
        <button type="submit" className="btn-primary min-h-[48px] w-full text-base" disabled={lines.length === 0 || saving}>
          {saving ? "Saving…" : "Record sale"}
        </button>
      </div>
    </form>
  );
}
