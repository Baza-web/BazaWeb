import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { seedDefaultAccounts } from "@/lib/ledger";
import { amountInBox, OPENING_REFERENCE, OPENING_TYPES, type OpeningType } from "@/lib/openingBalances";
import { AddOpeningAccount, OpeningBalancesList, type OpeningRow } from "@/components/OpeningBalances";
import { formatDate, formatMoney } from "@/lib/utils";
import { openingState } from "./actions";

export const metadata = { title: "Opening balances" };

/** Every account's balance on the day the books start here. Saved as often as needed; see src/lib/openingBalances.ts. */
export default async function OpeningBalancesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  // A business that never opened Accounting has no accounts yet. Adding the standard ones is safe to repeat.
  if ((await db.account.count()) === 0) await seedDefaultAccounts();
  const [{ listed, posted }, entries, { saved }] = await Promise.all([
    openingState(),
    db.journalEntry.findMany({ where: { reference: OPENING_REFERENCE }, orderBy: { createdAt: "asc" }, include: { createdBy: { select: { name: true } }, lines: { select: { debit: true } } } }),
    searchParams,
  ]);

  const kinds: readonly string[] = OPENING_TYPES;
  const rows: OpeningRow[] = listed.map((a) => {
    const net = posted.get(a.id) ?? 0;
    // An income or expense account that got an opening balance elsewhere is listed with the equity ones, so it can be taken out again.
    return { id: a.id, code: a.code, name: a.active ? a.name : `${a.name} (switched off)`, group: kinds.includes(a.type) ? (a.type as OpeningType) : "EQUITY", debit: amountInBox(net > 0 ? net : 0), credit: amountInBox(net < 0 ? -net : 0) };
  });
  const equity = listed.filter((a) => a.type === "EQUITY").map((a) => ({ id: a.id, label: `${a.code} ${a.name}` }));
  const balancingId = (listed.find((a) => a.code === "3000" && a.type === "EQUITY") ?? listed.find((a) => a.type === "EQUITY"))?.id ?? "";
  const first = entries[0];
  const justSaved = saved && entries.some((e) => e.entryNumber === saved) ? saved : null;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title">Opening balances</h1>
          <p className="mt-1 text-sm text-stone-600">What every account held on the day the books start in this system. Fill in a debit or a credit for each account that has a balance, and leave the others empty.</p>
        </div>
        <Link href="/accounting" className="btn-secondary min-h-[44px]">Back to Accounting</Link>
      </div>

      {justSaved && (
        <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-900">
          Saved as journal entry {justSaved}. The Trial Balance and the Balance Sheet show the new figures now.
        </p>
      )}

      {entries.length > 0 && (
        <section className="card" aria-labelledby="so-far">
          <h2 id="so-far" className="section-title">Saved so far</h2>
          <p className="mt-1 text-sm text-stone-600">The boxes below show what is saved. Change any of them and save again: only the change is posted, as one more entry, and the earlier ones stay as they are.</p>
          <ul className="mt-3 divide-y divide-stone-200 text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                <span className="font-medium text-ink-900">{e.entryNumber}</span>
                <span className="text-stone-600">{e.description}, dated {formatDate(e.date)}, by {e.createdBy.name}</span>
                <span className="ml-auto font-medium text-ink-900">{formatMoney(e.lines.reduce((s, l) => s + l.debit, 0), session.currency)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <Link href="/accounting/journal-entries" className="inline-flex min-h-[44px] items-center font-medium text-brand-700 underline underline-offset-4 hover:no-underline">See these in Journal Entries</Link>
          </p>
        </section>
      )}

      <AddOpeningAccount />

      <OpeningBalancesList
        key={`${entries.length}-${entries.at(-1)?.id ?? "none"}`}
        rows={rows}
        equity={equity}
        balancingId={balancingId}
        date={(first?.date ?? new Date()).toISOString().slice(0, 10)}
        currency={session.currency}
        postedBefore={entries.length > 0}
      />

      <p className="text-sm text-stone-600">
        Income and expenses are not in this list: they start from nothing on that day. If you have months of earlier sales and costs to bring in, use{" "}
        <Link href="/accounting/import-history" className="font-medium text-brand-700 underline underline-offset-4 hover:no-underline">Import Historical Totals</Link>.
      </p>
    </div>
  );
}
