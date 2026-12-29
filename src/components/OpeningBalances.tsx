"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addOpeningAccount, saveOpeningBalances } from "@/app/(app)/accounting/opening-balances/actions";
import { FieldError, FieldForm } from "@/components/FieldForm";
import type { CurrencyCode } from "@/lib/currency";
import { OPENING_TYPES, TYPE_WORDS, typedAmount, type OpeningType } from "@/lib/openingBalances";
import { formatMoney } from "@/lib/utils";

export type OpeningRow = { id: string; code: string; name: string; group: OpeningType; debit: string; credit: string };

const BOX = "input text-right font-medium";
const PROBLEM = "mt-1 text-sm font-medium text-red-700";

/** Is an account missing? It is added here and shows in the list at once; what is typed in the list stays. */
export function AddOpeningAccount() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ error: string; field?: string } | { added: string } | null>(null);
  const wrong = (field: string) => (said && "error" in said && said.field === field ? said.error : null);

  function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaid(null);
    start(async () => {
      const result = await addOpeningAccount(data).catch(() => ({ error: "That didn't go through. Check your connection and try again." }));
      setSaid(result);
      if ("added" in result) {
        form.reset();
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={add} className="card space-y-4" aria-labelledby="add-account">
      <div>
        <h2 id="add-account" className="section-title">Is an account missing?</h2>
        <p className="mt-1 text-sm text-stone-600">Add it here, for example Stated Capital, Director&apos;s Account or a payable for each salesperson. It shows in the list below at once.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <label className="label" htmlFor="new-name">Account name</label>
          <input id="new-name" name="name" className="input" required maxLength={80} autoComplete="off" aria-invalid={!!wrong("name")} aria-describedby="new-name-problem" />
          {wrong("name") && <p id="new-name-problem" className={PROBLEM}>{wrong("name")}</p>}
        </div>
        <div>
          <label className="label" htmlFor="new-type">Kind</label>
          <select id="new-type" name="type" className="input" defaultValue="LIABILITY" aria-describedby="new-type-problem">
            {OPENING_TYPES.map((t) => <option key={t} value={t}>{TYPE_WORDS[t].title}</option>)}
          </select>
          {wrong("type") && <p id="new-type-problem" className={PROBLEM}>{wrong("type")}</p>}
        </div>
        <div>
          <label className="label" htmlFor="new-code">Number (if you have one)</label>
          <input id="new-code" name="code" className="input" maxLength={20} autoComplete="off" placeholder="Next free one" aria-invalid={!!wrong("code")} aria-describedby="new-code-problem" />
          {wrong("code") && <p id="new-code-problem" className={PROBLEM}>{wrong("code")}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="btn-secondary min-h-[44px] disabled:cursor-wait">{busy ? "Adding…" : "Add account"}</button>
        <p role="status" className="text-sm font-medium text-green-800">{said && "added" in said ? `Added ${said.added}. It is in the list below.` : ""}</p>
        {said && "error" in said && !said.field && <p role="alert" className="text-sm font-medium text-red-700">{said.error}</p>}
      </div>
    </form>
  );
}

/**
 * The list itself: a debit or a credit for every account, added up as it is
 * typed. Saving posts only what changed since the last time.
 */
export function OpeningBalancesList({ rows, equity, balancingId, date, currency, postedBefore }: { rows: OpeningRow[]; equity: { id: string; label: string }[]; balancingId: string; date: string; currency: CurrencyCode; postedBefore: boolean }) {
  const [typed, setTyped] = useState<Record<string, { debit: string; credit: string }>>(() => Object.fromEntries(rows.map((r) => [r.id, { debit: r.debit, credit: r.credit }])));
  const [balancing, setBalancing] = useState(balancingId);
  const at = (id: string) => typed[id] ?? { debit: "", credit: "" };
  const set = (id: string, side: "debit" | "credit", value: string) => setTyped((now) => ({ ...now, [id]: { ...(now[id] ?? { debit: "", credit: "" }), [side]: value } }));

  const sums = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const row of rows) {
      const here = typed[row.id] ?? { debit: "", credit: "" };
      debit += Math.round((typedAmount(here.debit) ?? 0) * 100);
      credit += Math.round((typedAmount(here.credit) ?? 0) * 100);
    }
    return { debit: debit / 100, credit: credit / 100, difference: (debit - credit) / 100 };
  }, [rows, typed]);
  const taker = equity.find((e) => e.id === balancing)?.label ?? "the account you choose";

  return (
    <FieldForm action={saveOpeningBalances} submit={postedBefore ? "Save the changes" : "Save opening balances"} pending="Saving…" className="space-y-6" buttonClassName="btn-primary min-h-[44px] w-full sm:w-auto" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
      <div className="card">
        <label className="label" htmlFor="date">These balances are from</label>
        <input id="date" name="date" type="date" required defaultValue={date} className="input max-w-[12rem]" aria-describedby="date-help date-problem" />
        <p id="date-help" className="mt-1 text-sm text-stone-600">The day the books start in this system. Usually the first day of your financial year.</p>
        <FieldError name="date" className={PROBLEM} />
      </div>

      {OPENING_TYPES.map((group) => {
        const mine = rows.filter((r) => r.group === group);
        if (mine.length === 0) return null;
        return (
          <section key={group} className="card" aria-labelledby={`group-${group}`}>
            <h2 id={`group-${group}`} className="section-title">{TYPE_WORDS[group].title}</h2>
            <p className="mt-1 text-sm text-stone-600">{TYPE_WORDS[group].help}</p>
            <div className="mt-4 hidden grid-cols-[minmax(0,1fr)_9.5rem_9.5rem] gap-3 border-b border-stone-200 pb-2 text-xs font-semibold uppercase tracking-wide text-stone-600 sm:grid" aria-hidden="true">
              <span>Account</span>
              <span className="text-right">Debit</span>
              <span className="text-right">Credit</span>
            </div>
            <ul className="divide-y divide-stone-200">
              {mine.map((row) => (
                <li key={row.id} className="grid grid-cols-2 gap-x-3 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem] sm:items-center">
                  <p className="col-span-2 min-w-0 text-sm text-ink-900 [overflow-wrap:anywhere] sm:col-span-1">
                    <span className="mr-2 text-stone-500">{row.code}</span>
                    <span className="font-medium">{row.name}</span>
                  </p>
                  {(["debit", "credit"] as const).map((side) => {
                    const name = `${side === "debit" ? "d" : "c"}:${row.id}`;
                    return (
                      <div key={side}>
                        <label htmlFor={name} className="label sm:sr-only">{side === "debit" ? "Debit" : "Credit"}<span className="sr-only">, {row.name}</span></label>
                        <input id={name} name={name} inputMode="decimal" autoComplete="off" maxLength={20} placeholder="0.00" value={at(row.id)[side]} onChange={(e) => set(row.id, side, e.target.value)} className={BOX} aria-describedby={`${name}-problem`} />
                        <FieldError name={name} className={PROBLEM} />
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="card space-y-4" aria-labelledby="totals">
        <h2 id="totals" className="section-title">Do the two sides agree?</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex items-baseline justify-between gap-3 rounded-xl bg-stone-50 px-4 py-3 sm:block">
            <dt className="text-stone-600">All debits</dt>
            <dd className="whitespace-nowrap text-base font-semibold text-ink-900 sm:text-lg" data-total="debit">{formatMoney(sums.debit, currency)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 rounded-xl bg-stone-50 px-4 py-3 sm:block">
            <dt className="text-stone-600">All credits</dt>
            <dd className="whitespace-nowrap text-base font-semibold text-ink-900 sm:text-lg" data-total="credit">{formatMoney(sums.credit, currency)}</dd>
          </div>
        </dl>
        <p role="status" className={`rounded-lg px-3 py-2 text-sm font-medium ${sums.difference === 0 ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>
          {sums.difference === 0
            ? "Yes. Debits and credits are the same."
            : `Not yet: the ${sums.difference > 0 ? "debits" : "credits"} are ${formatMoney(Math.abs(sums.difference), currency)} more. If you save like this, that amount goes to ${taker} as a ${sums.difference > 0 ? "credit" : "debit"}, so that the books balance.`}
        </p>
        <div>
          <label className="label" htmlFor="balancing">A difference goes to</label>
          <select id="balancing" name="balancing" value={balancing} onChange={(e) => setBalancing(e.target.value)} className="input max-w-sm" aria-describedby="balancing-problem">
            {equity.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
          <FieldError name="balancing" className={PROBLEM} />
        </div>
      </section>
    </FieldForm>
  );
}
