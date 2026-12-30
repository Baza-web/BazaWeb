import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { getAccountingHealth } from "@/lib/accountingHealth";
import { seedDefaultChartOfAccounts } from "../chart-of-accounts/actions";
import { setAccountingLockThrough, clearAccountingLock } from "./actions";
import { BackfillButton } from "@/components/BackfillButton";
import { formatDate } from "@/lib/utils";

export default async function AccountingSetupPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const [accountCount, openingAlready, health, business] = await Promise.all([
    db.account.count(),
    db.journalEntry.findFirst({ where: { reference: "OPENING-BALANCES" } }),
    getAccountingHealth(),
    db.business.findUniqueOrThrow({
      where: { id: session.businessId },
      select: { accountingLockedThrough: true, accountingLockedByEmail: true, accountingLockedAt: true },
    }),
  ]);

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Accounting Setup</h1>
          <p className="text-sm text-stone-500">A one-time walkthrough to get the double-entry ledger ready to rely on.</p>
        </div>
        <Link href="/accounting" className="btn-secondary">
          Back to Accounting
        </Link>
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">1. Chart of Accounts</h2>
        {accountCount > 0 ? (
          <p className="text-sm text-green-700">{accountCount} accounts are set up.</p>
        ) : (
          <>
            <p className="text-sm text-stone-500">Seed the default chart of accounts to get started.</p>
            <form action={seedDefaultChartOfAccounts}>
              <button type="submit" className="btn-primary">
                Seed default accounts
              </button>
            </form>
          </>
        )}
        <Link href="/accounting/chart-of-accounts" className="text-sm text-brand-700 hover:underline">
          Review or customize the chart of accounts →
        </Link>
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">2. Opening balances</h2>
        <p className="text-sm text-stone-500">
          If the business was already running before this ledger existed, enter what every account held on the day the books
          start here: cash, bank, stock, what customers owe, every payable, capital and the directors&apos; accounts. Accounts that
          are missing can be added on the same page, and it can be saved again whenever something needs correcting.
        </p>
        <p className="text-sm text-stone-500">
          {openingAlready ? "Opening balances are saved. Open them to check or change them." : "Nothing is saved yet."}
        </p>
        <Link href="/accounting/opening-balances" className="btn-primary">
          {openingAlready ? "Open opening balances" : "Enter opening balances"}
        </Link>
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">3. Backfill historic transactions</h2>
        <p className="text-sm text-stone-500">
          Sales and expenses recorded before auto-posting existed have no journal entry yet — post them now, using each one&apos;s
          original date, so the ledger reflects the full history.
        </p>
        <BackfillButton unpostedSales={health.unpostedSales} unpostedExpenses={health.unpostedExpenses} />
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">4. Check everything&apos;s healthy</h2>
        <p className="text-sm text-stone-500">Once the steps above are done, confirm the books are internally consistent.</p>
        <Link href="/accounting/health-check" className="btn-secondary">
          Open Health Check
        </Link>
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">5. Close an accounting period</h2>
        <p className="text-sm text-stone-500">
          Once a month&apos;s been reported to your accountant or the tax authority, lock it — any new Sale, Expense, or
          manual Journal Entry dated on or before that date gets refused until it&apos;s reopened.
        </p>
        {business.accountingLockedThrough ? (
          <>
            <p className="text-sm text-green-700">
              Locked through {formatDate(business.accountingLockedThrough)} — by {business.accountingLockedByEmail}
              {business.accountingLockedAt && ` on ${formatDate(business.accountingLockedAt)}`}.
            </p>
            <form action={clearAccountingLock}>
              <button type="submit" className="btn-secondary">
                Reopen (clear the lock)
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="text-sm text-stone-500">Nothing is locked — every date is still open to post to.</p>
            <form action={setAccountingLockThrough} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="label">Lock through</label>
                <input className="input" type="date" name="lockedThrough" required />
              </div>
              <button type="submit" className="btn-primary">
                Lock period
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
