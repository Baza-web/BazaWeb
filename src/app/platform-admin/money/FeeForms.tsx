import { CaretDown } from "@/components/icons";
import { CurrencySelect } from "@/components/CurrencySelect";
import { SupportForm } from "@/components/support/SupportForm";
import type { Fee } from "@/lib/clientMoney";
import { dayValue, EVERY, METHODS, receiptNumber, showDay, today } from "@/lib/clientMoneyMath";
import { TOOLS } from "@/lib/tools";
import { formatMoney } from "@/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import { deleteFee, endFee, saveFee, saveNewFee, savePayment, undoPayment } from "./actions";
import { Remind } from "./Remind";
import { price, standing, timeOf } from "./words";

const FIELD = "input min-h-[44px] text-base sm:text-sm";

function Fold({ label, open, children }: { label: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="group/fold border-t border-stone-100" open={open}>
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 text-sm font-medium text-ink-900">
        {label}
        <CaretDown size={16} aria-hidden="true" className="shrink-0 text-stone-500 group-open/fold:rotate-180" />
      </summary>
      <div className="space-y-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

function TermFields({ id, fee, locked = false }: { id: string; fee?: Fee; locked?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${id}-what`}>
          What they pay for
        </label>
        <input className={FIELD} id={`${id}-what`} name="what" required maxLength={120} defaultValue={fee?.what} list={`${id}-tools`} autoComplete="off" placeholder="Books That Never Sleep" />
        <datalist id={`${id}-tools`}>
          {TOOLS.map((t) => (
            <option key={t.key} value={t.name} />
          ))}
        </datalist>
      </div>
      <div>
        <label className="label" htmlFor={`${id}-amount`}>
          Price{fee ? ` (${fee.currency})` : ""}
        </label>
        <input className={FIELD} id={`${id}-amount`} name="amount" required inputMode="decimal" maxLength={16} defaultValue={fee?.amount} autoComplete="off" />
      </div>
      {!fee && (
        <div>
          <label className="label" htmlFor={`${id}-currency`}>
            Currency
          </label>
          <CurrencySelect id={`${id}-currency`} suggested={null} />
        </div>
      )}
      {!locked && (
        <>
          <div>
            <label className="label" htmlFor={`${id}-every`}>
              How often
            </label>
            <select className={FIELD} id={`${id}-every`} name="every" defaultValue={fee?.every ?? "MONTH"}>
              {Object.entries(EVERY).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`${id}-first`}>
              First payment due
            </label>
            <input className={FIELD} id={`${id}-first`} name="firstDueOn" type="date" required defaultValue={fee ? dayValue(fee.firstDueOn) : undefined} aria-describedby={`${id}-first-help`} />
            <p id={`${id}-first-help`} className="mt-1 text-xs text-stone-600">
              First month free? Choose a day one month from now.
            </p>
          </div>
        </>
      )}
      {locked && <p className="text-sm text-stone-600 sm:col-span-2">They have already paid, so only the name and the price can change. A new price counts from the next payment.</p>}
    </div>
  );
}

export const NewFee = ({ clientId, first }: { clientId: string; first: boolean }) => (
  <Fold label={first ? "Write down a price" : "Add another price"} open={first}>
    <SupportForm action={saveNewFee.bind(null, clientId)} submit="Save the price" pending="Saving…">
      <TermFields id="new-fee" />
    </SupportForm>
  </Fold>
);

function PaymentForm({ fee }: { fee: Fee }) {
  const id = `pay-${fee.id}`;
  return (
    <SupportForm action={savePayment.bind(null, fee.id, fee.currency, fee.paid)} submit="Save the payment" pending="Saving…">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-amount`}>
            Amount that arrived ({fee.currency})
          </label>
          <input className={FIELD} id={`${id}-amount`} name="amount" required inputMode="decimal" maxLength={16} defaultValue={fee.amount} autoComplete="off" />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-day`}>
            Day it arrived
          </label>
          <input className={FIELD} id={`${id}-day`} name="receivedOn" type="date" required defaultValue={dayValue(today())} max={dayValue(today())} />
        </div>
        {fee.every !== "ONCE" && (
          <div>
            <label className="label" htmlFor={`${id}-periods`}>
              Pays for
            </label>
            <select className={FIELD} id={`${id}-periods`} name="periods" defaultValue="1">
              {(fee.every === "MONTH" ? [1, 2, 3, 4, 5, 6, 9, 12, 24] : [1, 2, 3]).map((n) => (
                <option key={n} value={n}>
                  {timeOf(fee.every, n)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label" htmlFor={`${id}-method`}>
            Paid by
          </label>
          <select className={FIELD} id={`${id}-method`} name="method" defaultValue={METHODS[0]}>
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`${id}-note`}>
            Note, only for you (not on the receipt)
          </label>
          <input className={FIELD} id={`${id}-note`} name="note" maxLength={200} autoComplete="off" />
        </div>
      </div>
    </SupportForm>
  );
}

/** One price a client pays, on that client's page. The keys close a part once it is saved, so it isn't sent again by mistake. */
export function FeeCard({ fee, from }: { fee: Fee; from: string }) {
  const { label, tone } = standing(fee);
  const payments = [...fee.payments].reverse();
  const newest = payments.find((p) => !p.cancelledAt);
  const asking = fee.state !== "ended" && fee.state !== "paid";
  return (
    <article className="rounded-lg border border-stone-200 px-4 pt-4" aria-labelledby={`fee-${fee.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pb-4">
        <div className="min-w-0">
          <h3 id={`fee-${fee.id}`} className="font-medium text-ink-900 [overflow-wrap:anywhere]">
            {fee.what}
          </h3>
          <p className="text-sm text-stone-600">{price(fee)}</p>
        </div>
        <span className={`badge ${tone}`}>{label}</span>
      </div>
      {fee.state === "late" && (
        <p className="pb-4 text-sm text-red-700">
          {formatMoney(fee.owed, fee.currency)} is late{fee.behind > 1 ? `, for ${timeOf(fee.every, fee.behind)}` : ""}.
        </p>
      )}
      {(fee.state === "late" || fee.state === "soon") && (
        <div className="pb-4">
          <Remind fee={fee} from={from} />
        </div>
      )}
      {asking && (
        <Fold key={`pay-${fee.paid}`} label="They paid">
          <PaymentForm fee={fee} />
        </Fold>
      )}
      {payments.length > 0 && (
        <Fold label={`Payments (${payments.length})`} open={payments.length <= 3}>
          <ul className="divide-y divide-stone-100">
            {payments.map((p) => (
              <li key={p.id} className="space-y-2 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <p className="min-w-0">
                    <span className={`font-medium ${p.cancelledAt ? "text-stone-600 line-through" : "text-ink-900"}`}>{formatMoney(p.amount, fee.currency)}</span>
                    <span className="block text-stone-600 [overflow-wrap:anywhere]">
                      {showDay(p.receivedOn)}, {p.method.toLowerCase()}
                      {p.covered && `. Pays for ${showDay(p.covered.from)} to ${showDay(p.covered.to)}`}
                      {p.note && `. ${p.note}`}
                    </span>
                    {p.cancelledAt && <span className="block text-red-700 [overflow-wrap:anywhere]">Cancelled: {p.cancelReason}</span>}
                  </p>
                  <Link href={`/platform-admin/money/receipts/${p.id}`} className="inline-flex min-h-[44px] items-center font-medium text-brand-700 underline">
                    Receipt {receiptNumber(p.number)}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          {newest && (
            <details className="text-sm">
              <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-stone-600 underline">Cancel the newest payment ({receiptNumber(newest.number)})</summary>
              <div className="pt-2">
                <SupportForm action={undoPayment.bind(null, fee.id, newest.id)} submit="Cancel this payment" pending="Cancelling…" secondary>
                  <div>
                    <label className="label" htmlFor={`why-${newest.id}`}>
                      Why
                    </label>
                    <input className={FIELD} id={`why-${newest.id}`} name="reason" required maxLength={200} autoComplete="off" placeholder="Typed the wrong amount" />
                    <p className="mt-1 text-xs text-stone-600">It stays on the list, crossed out. No money is sent back from here.</p>
                  </div>
                </SupportForm>
              </div>
            </details>
          )}
        </Fold>
      )}
      <Fold key={fee.state === "ended" ? "ended" : "running"} label={fee.state === "ended" ? "Open again" : "Change or end"}>
        {fee.state === "ended" ? (
          <SupportForm action={endFee.bind(null, fee.id, false)} submit="Open it again" pending="Opening…" secondary>
            <p className="text-sm text-stone-600">For when it was ended by mistake. The days since then count as unpaid. If they come back after a break, add a new price instead.</p>
          </SupportForm>
        ) : (
          <>
            <SupportForm action={saveFee.bind(null, fee.id, fee.currency)} submit="Save the change" pending="Saving…" done="Saved." secondary>
              <TermFields key={fee.paid > 0 ? "locked" : "free"} id={`edit-${fee.id}`} fee={fee} locked={fee.paid > 0} />
            </SupportForm>
            <div className="border-t border-stone-100 pt-4">
              {payments.length === 0 ? (
                <SupportForm action={deleteFee.bind(null, fee.id)} submit="Delete this price" pending="Deleting…" secondary>
                  <p className="text-sm text-stone-600">Written down by mistake? Nothing was paid on it, so it can go.</p>
                </SupportForm>
              ) : (
                fee.state !== "paid" && (
                  <SupportForm action={endFee.bind(null, fee.id, true)} submit="End it today" pending="Ending…" secondary>
                    <p className="text-sm text-stone-600">Nothing more will be expected. The payments stay. It doesn&apos;t stop them using the system: take the tick away above for that.</p>
                  </SupportForm>
                )
              )}
            </div>
          </>
        )}
      </Fold>
    </article>
  );
}
