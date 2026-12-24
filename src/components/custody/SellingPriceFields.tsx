"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useCurrency } from "@/components/CurrencyProvider";
import { CURRENCY_CODES, CURRENCY_NAMES, toBook, type CurrencyCode } from "@/lib/currency";
import { pricePerCarat, totalFromPerCarat } from "@/lib/priceCode";
import { formatMoney } from "@/lib/utils";

function toNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function show(n: number | null): string {
  return n === null ? "" : String(n);
}

/**
 * The item form's selling price, enterable two ways: as a total, or per
 * carat. Whichever the person types last is kept and the other is worked out
 * from the carat weight typed in the same form (the input named by
 * `caratInputName`). Submitted: the total (`name="sellingPrice"`) and the
 * currency it is in (`name="priceCurrency"`); the server converts it for the
 * books. Only currencies with a known rate are offered.
 */
export function SellingPriceFields({
  defaultValue,
  defaultCarat,
  disabled = false,
  caratInputName = "caratWeight",
  hideWithoutCarat = false,
  defaultCurrency,
  rates,
}: {
  defaultValue?: number;
  defaultCarat?: number | null;
  disabled?: boolean;
  caratInputName?: string;
  /** On the edit form of an item that has no carat weight (most jewellery), leave the per-carat box out. */
  hideWithoutCarat?: boolean;
  /** The currency the item is priced in now; left out = the books' currency. */
  defaultCurrency?: CurrencyCode;
  /** Known rates: books per one unit of each other currency. */
  rates: Partial<Record<CurrencyCode, number>>;
}) {
  const book = useCurrency();
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency ?? book);
  const offered = CURRENCY_CODES.filter((c) => c === book || c === defaultCurrency || rates[c]);
  const rate = rates[currency];
  const id = useId();
  const totalRef = useRef<HTMLInputElement>(null);
  const [carat, setCarat] = useState<number | null>(defaultCarat && defaultCarat > 0 ? defaultCarat : null);
  const [total, setTotal] = useState(defaultValue === undefined ? "" : String(defaultValue));
  const [perCt, setPerCt] = useState(show(pricePerCarat(defaultValue ?? null, defaultCarat)));
  // Which box the person typed in last — the other one follows it when the weight changes.
  const lastEdited = useRef<"total" | "perCarat">("total");
  const totalValue = useRef(total);
  const perCtValue = useRef(perCt);
  totalValue.current = total;
  perCtValue.current = perCt;

  useEffect(() => {
    const form = totalRef.current?.form;
    const caratInput = form?.elements.namedItem(caratInputName);
    if (!(caratInput instanceof HTMLInputElement)) return;
    const sync = () => {
      const c = toNumber(caratInput.value);
      const usable = c !== null && c > 0 ? c : null;
      setCarat(usable);
      if (lastEdited.current === "perCarat") {
        const t = totalFromPerCarat(toNumber(perCtValue.current), usable);
        if (t !== null) setTotal(String(t));
      } else {
        setPerCt(show(pricePerCarat(toNumber(totalValue.current), usable)));
      }
    };
    caratInput.addEventListener("input", sync);
    return () => caratInput.removeEventListener("input", sync);
  }, [caratInputName]);

  function onTotal(value: string) {
    lastEdited.current = "total";
    setTotal(value);
    setPerCt(show(pricePerCarat(toNumber(value), carat)));
  }

  function onPerCarat(value: string) {
    lastEdited.current = "perCarat";
    setPerCt(value);
    const t = totalFromPerCarat(toNumber(value), carat);
    setTotal(t === null ? "" : String(t));
  }

  const showPerCarat = !(hideWithoutCarat && carat === null);

  return (
    <>
      <div>
        <label className="label" htmlFor={`${id}-currency`}>
          Price currency
        </label>
        <select
          id={`${id}-currency`}
          className="input"
          name="priceCurrency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          disabled={disabled}
          aria-describedby={`${id}-currency-help`}
        >
          {offered.map((c) => (
            <option key={c} value={c}>
              {c} — {CURRENCY_NAMES[c]}
            </option>
          ))}
        </select>
        <p id={`${id}-currency-help`} className="mt-1 text-xs text-stone-500">
          {offered.length === 1
            ? "To price in another currency, the Owner first adds an exchange rate in Settings."
            : currency === book
              ? "Pick another one to price this item in dollars, baht and so on."
              : "The price stays fixed in this currency. Its value in your books follows the exchange rate."}
        </p>
      </div>
      <div>
        <label className="label" htmlFor={`${id}-total`}>
          Selling price ({currency})
        </label>
        <input
          ref={totalRef}
          id={`${id}-total`}
          className="input"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          name="sellingPrice"
          value={total}
          onChange={(e) => onTotal(e.target.value)}
          disabled={disabled}
          required
        />
        {currency !== book && rate && toNumber(total) !== null && (
          <p className="mt-1 text-xs text-stone-500">{formatMoney(toBook(toNumber(total)!, rate, book), book)} in your books at today&apos;s rate</p>
        )}
      </div>
      {showPerCarat && (
        <div>
          <label className="label" htmlFor={`${id}-perct`}>
            Selling price per carat ({currency})
          </label>
          <input
            id={`${id}-perct`}
            className="input"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={perCt}
            onChange={(e) => onPerCarat(e.target.value)}
            disabled={disabled || carat === null}
            aria-describedby={`${id}-perct-help`}
          />
          <p id={`${id}-perct-help`} className="mt-1 text-xs text-stone-500">
            {carat === null
              ? "Fill in the carat weight first to price per carat."
              : `Type either box — the other is worked out from ${carat} ct.`}
          </p>
        </div>
      )}
    </>
  );
}
