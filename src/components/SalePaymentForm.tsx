"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordSalePayment } from "@/app/(app)/sales/actions";
import { RateField, type KnownRates } from "@/components/RateField";
import { CURRENCY_CODES, CURRENCY_NAMES, isUsableRate, type CurrencyCode } from "@/lib/currency";
import { outstandingOf, paymentEffect, type OpenSale } from "@/lib/saleMoney";
import { formatMoney } from "@/lib/utils";

const METHODS = ["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"] as const;

export function SalePaymentForm({
  saleId,
  sale,
  book,
  rates,
  ratesFrom,
  defaultMethod,
}: {
  saleId: string;
  sale: OpenSale;
  book: CurrencyCode;
  rates: KnownRates;
  ratesFrom: string | null;
  defaultMethod: string;
}) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const owed = outstandingOf(sale, book);
  const [currency, setCurrency] = useState<CurrencyCode>(owed.currency);
  const [amount, setAmount] = useState("");
  // The one other currency involved: the money's own, or the invoice's when the money is in the books' currency.
  const foreignFor = (c: CurrencyCode) => (c !== book ? c : sale.currency);
  const foreign = foreignFor(currency);
  const [rate, setRate] = useState(String((foreign && rates[foreign]) ?? ""));
  // An invoice in another currency can only be settled in that currency or in the books' own.
  const choices = sale.currency ? ([sale.currency, book] as const) : CURRENCY_CODES;

  const typedAmount = Number(amount);
  const effect =
    currency !== owed.currency && typedAmount > 0 && isUsableRate(Number(rate))
      ? paymentEffect(sale, book, { currency, amount: typedAmount, rate: Number(rate) })
      : null;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(null);
    startTransition(async () => {
      try {
        const result = await recordSalePayment(saleId, new FormData(form));
        if ("error" in result) return setError(result.error);
        form.reset();
        setAmount("");
        router.refresh();
      } catch {
        setError("The payment could not be saved. Check your connection and the payment list above, then try again.");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-amount`}>
            Amount (balance {formatMoney(owed.amount, owed.currency)})
          </label>
          <input
            id={`${id}-amount`}
            className="input"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            max={currency === owed.currency ? owed.amount : undefined}
            name="amount"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-currency`}>
            Currency received
          </label>
          <select
            id={`${id}-currency`}
            className="input"
            name="currency"
            value={currency}
            onChange={(e) => {
              const next = e.target.value as CurrencyCode;
              const nextForeign = foreignFor(next);
              setCurrency(next);
              if (nextForeign !== foreign) setRate(String((nextForeign && rates[nextForeign]) ?? ""));
            }}
          >
            {choices.map((c) => (
              <option key={c} value={c}>
                {c} — {CURRENCY_NAMES[c]}
              </option>
            ))}
          </select>
        </div>
        {foreign && (
          <RateField currency={foreign} book={book} known={rates[foreign]} ratesFrom={ratesFrom} value={rate} onChange={setRate} />
        )}
        <div>
          <label className="label" htmlFor={`${id}-method`}>
            Method
          </label>
          <select id={`${id}-method`} className="input" name="method" defaultValue={defaultMethod}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-reference`}>
            Reference (optional)
          </label>
          <input id={`${id}-reference`} className="input" type="text" name="reference" placeholder="e.g. receipt #" />
        </div>
      </div>
      {effect && (
        <p className="text-sm text-stone-600">
          Settles {formatMoney(effect.settledInCurrency ?? effect.settledInBooks, owed.currency)} of the {formatMoney(owed.amount, owed.currency)} balance.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Record payment"}
      </button>
    </form>
  );
}
