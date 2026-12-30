/**
 * Opening balances: what every account held on the day the books start here.
 *
 * The accountant fills in one list, a debit or a credit per account, the way a
 * trial balance is written. It can be saved again later: only what changed is
 * posted, as one more journal entry, so nothing that was posted is ever edited.
 * No "server-only" here: the page's boxes add up with the same rules.
 */
export const OPENING_REFERENCE = "OPENING-BALANCES";

/** Income and expenses start from nothing; only these three kinds carry a balance over. */
export const OPENING_TYPES = ["ASSET", "LIABILITY", "EQUITY"] as const;
export type OpeningType = (typeof OPENING_TYPES)[number];

export const TYPE_WORDS: Record<OpeningType, { title: string; help: string; side: "debit" | "credit" }> = {
  ASSET: { title: "Assets", help: "What the business has: cash, bank, stock, money customers owe. Normally a debit.", side: "debit" },
  LIABILITY: { title: "Liabilities", help: "What the business owes: suppliers, salaries, commissions, other companies. Normally a credit.", side: "credit" },
  EQUITY: { title: "Equity", help: "Capital and the owners' and directors' accounts. Normally a credit.", side: "credit" },
};

const cents = (n: number) => Math.round(n * 100);
const fromCents = (c: number) => c / 100;

/** "1,250,000.50" or "1250000.5" is an amount; an empty box is nothing. Anything else is null. */
export function typedAmount(text: string): number | null {
  const plain = text.replace(/[\s,]/g, "");
  if (plain === "") return 0;
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(plain)) return null;
  return Number(plain);
}

/** How a saved amount is shown back in its box. Nothing for nothing. */
export function amountInBox(amount: number): string {
  return amount === 0 ? "" : amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export type OpeningAccount = { id: string; name: string };
export type TypedRow = { debit: string; credit: string };
export type OpeningLine = { accountId: string; debit: number; credit: number };
export type OpeningPlan =
  | { error: string; field?: string }
  | {
      /** Only what differs from what is posted already. Empty when nothing changed. */
      lines: OpeningLine[];
      /** Debits minus credits as typed. What is not zero goes to the balancing account. */
      difference: number;
      totalDebit: number;
      totalCredit: number;
    };

/**
 * `posted` is each account's opening balance so far, debit minus credit.
 * `typed` is what every box says now. The balancing account takes whatever
 * the two columns differ by, on top of what was typed for it.
 */
export function planOpening(accounts: OpeningAccount[], posted: Map<string, number>, typed: Map<string, TypedRow>, balancingId: string): OpeningPlan {
  const want = new Map<string, number>();
  let totalDebit = 0;
  let totalCredit = 0;
  for (const account of accounts) {
    const row = typed.get(account.id) ?? { debit: "", credit: "" };
    const debit = typedAmount(row.debit);
    const credit = typedAmount(row.credit);
    if (debit === null) return { error: `Write the amount for ${account.name} as a number, for example 1250000.50.`, field: `d:${account.id}` };
    if (credit === null) return { error: `Write the amount for ${account.name} as a number, for example 1250000.50.`, field: `c:${account.id}` };
    if (debit > 0 && credit > 0) return { error: `${account.name} has a debit and a credit. Keep one and empty the other.`, field: `c:${account.id}` };
    totalDebit += cents(debit);
    totalCredit += cents(credit);
    want.set(account.id, cents(debit) - cents(credit));
  }
  const difference = totalDebit - totalCredit;
  if (difference !== 0) {
    if (!want.has(balancingId)) return { error: "Choose the account that takes the difference.", field: "balancing" };
    want.set(balancingId, want.get(balancingId)! - difference);
  }
  const lines: OpeningLine[] = [];
  for (const account of accounts) {
    const change = want.get(account.id)! - cents(posted.get(account.id) ?? 0);
    if (change > 0) lines.push({ accountId: account.id, debit: fromCents(change), credit: 0 });
    if (change < 0) lines.push({ accountId: account.id, debit: 0, credit: fromCents(-change) });
  }
  return { lines, difference: fromCents(difference), totalDebit: fromCents(totalDebit), totalCredit: fromCents(totalCredit) };
}

const RANGE: Record<OpeningType, [number, number]> = { ASSET: [1000, 1999], LIABILITY: [2000, 2999], EQUITY: [3000, 3999] };

/** The next free number in that kind's thousand, in tens after the highest one in use. */
export function nextAccountCode(type: OpeningType, taken: string[]): string | null {
  const [from, to] = RANGE[type];
  const used = new Set(taken);
  const inRange = taken.map(Number).filter((n) => Number.isInteger(n) && n >= from && n <= to);
  const after = inRange.length > 0 ? Math.floor(Math.max(...inRange) / 10) * 10 + 10 : from;
  for (let code = after; code <= to; code += 10) if (!used.has(String(code))) return String(code);
  for (let code = from; code <= to; code++) if (!used.has(String(code))) return String(code);
  return null;
}
