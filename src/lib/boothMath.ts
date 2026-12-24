import { asCurrency, roundMoney, type CurrencyCode } from "./currency";
import { parseScanInput } from "./custodyLabels";

/** Pure helpers for show booths, shared by the pages and the phone screens. */

export type Scannable = { id: string; sku: string; codes: string[] };

/** The stone a scanned label (or a typed stock number) means, among the ones listed on this screen. Works without a connection. */
export function matchScan<T extends Scannable>(raw: string, stones: T[]): T | null {
  const { qrCode, sku } = parseScanInput(raw);
  if (!sku) return null;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (qrCode) {
    const byCode = stones.find((s) => s.codes.some((c) => same(c, qrCode)));
    if (byCode) return byCode;
  }
  return stones.find((s) => same(s.sku, sku)) ?? null;
}

type SaleSums = { total: number; amountPaid: number; currency: string | null; totalInCurrency: number | null; paidInCurrency: number | null };
export type CurrencyTotal = { currency: CurrencyCode; sales: number; charged: number; paid: number };

/** What was taken at the booth, one line per currency the customers were charged in. */
export function totalsByCurrency(sales: SaleSums[], book: CurrencyCode): CurrencyTotal[] {
  const totals = new Map<CurrencyCode, CurrencyTotal>();
  for (const sale of sales) {
    const foreign = sale.currency !== null && sale.totalInCurrency !== null;
    const currency = foreign ? asCurrency(sale.currency) : book;
    const t = totals.get(currency) ?? { currency, sales: 0, charged: 0, paid: 0 };
    t.sales += 1;
    t.charged = roundMoney(t.charged + (foreign ? sale.totalInCurrency! : sale.total), currency);
    t.paid = roundMoney(t.paid + (foreign ? (sale.paidInCurrency ?? 0) : sale.amountPaid), currency);
    totals.set(currency, t);
  }
  return [...totals.values()].sort((a, b) => b.sales - a.sales || a.currency.localeCompare(b.currency));
}
