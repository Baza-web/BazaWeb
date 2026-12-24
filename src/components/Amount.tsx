import type { CurrencyCode } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";

/**
 * A money figure for a small tile. The number itself never breaks across
 * lines: on a phone the currency sits on its own small line above it.
 */
export function Amount({ value, currency }: { value: number; currency: CurrencyCode }) {
  const text = formatMoney(value, currency);
  const number = text.replace(currency, "").replace(/\s/g, "");
  return (
    <>
      <span className="block text-xs font-medium sm:inline sm:text-[length:inherit] sm:font-semibold">{currency} </span>
      <span className="whitespace-nowrap">{number}</span>
    </>
  );
}
