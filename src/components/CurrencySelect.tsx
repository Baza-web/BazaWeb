import { CURRENCY_CODES, CURRENCY_NAMES, type CurrencyCode } from "@/lib/currency";

/** The currency a new business keeps its accounts in. `suggested` is only a starting point; the person signing up confirms or changes it. */
export function CurrencySelect({ id, suggested, required = true }: { id: string; suggested: CurrencyCode | null; required?: boolean }) {
  return (
    <select id={id} className="input" name="currency" defaultValue={suggested ?? ""} required={required}>
      <option value="">Choose…</option>
      {CURRENCY_CODES.map((c) => (
        <option key={c} value={c}>
          {c} — {CURRENCY_NAMES[c]}
        </option>
      ))}
    </select>
  );
}
