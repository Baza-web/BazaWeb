"use client";

import { useEffect, useId, useRef, useState } from "react";
import { pricePerCarat, totalFromPerCarat } from "@/lib/priceCode";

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
 * `caratInputName`). Only the total is submitted (`name="sellingPrice"`), so
 * the server action is unchanged.
 */
export function SellingPriceFields({
  defaultValue,
  defaultCarat,
  disabled = false,
  caratInputName = "caratWeight",
  hideWithoutCarat = false,
}: {
  defaultValue?: number;
  defaultCarat?: number | null;
  disabled?: boolean;
  caratInputName?: string;
  /** On the edit form of an item that has no carat weight (most jewellery), leave the per-carat box out. */
  hideWithoutCarat?: boolean;
}) {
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
        <label className="label" htmlFor={`${id}-total`}>
          Selling price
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
      </div>
      {showPerCarat && (
        <div>
          <label className="label" htmlFor={`${id}-perct`}>
            Selling price per carat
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
