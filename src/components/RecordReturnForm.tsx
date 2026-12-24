"use client";

import { useCurrency } from "@/components/CurrencyProvider";
import { useId, useState } from "react";
import { requestMemoEdit } from "@/app/(app)/brokers/actions";
import { Feedback, useCustodyAction } from "@/components/custody/CustodyForms";
import { formatMoney } from "@/lib/utils";

type Item = { id: string; name: string; sku: string; outstanding: number; valueEach: number };
type Entry = { returned: number; sold: number; price: number };

const NUM = "input min-h-[44px] w-full text-base sm:text-sm";

/**
 * Settle pieces on a memo: each one either came back or was kept and paid
 * for. Sold pieces become a Sale when the change is applied — straight away
 * for the Owner, after another Owner/Admin approves for an Admin.
 */
export function RecordReturnForm({
  memoId,
  items,
  partyWord,
  appliesNow,
}: {
  memoId: string;
  items: Item[];
  partyWord: "broker" | "buyer";
  appliesNow: boolean;
}) {
  const currency = useCurrency();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [paid, setPaid] = useState("");
  const { pending, error, done, run } = useCustodyAction(requestMemoEdit.bind(null, memoId));

  const entry = (item: Item): Entry => entries[item.id] ?? { returned: 0, sold: 0, price: item.valueEach };
  function set(item: Item, patch: Partial<Entry>) {
    setEntries((prev) => {
      const next = { ...entry(item), ...patch };
      const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
      next.returned = Math.min(clamp(next.returned), item.outstanding);
      next.sold = Math.min(clamp(next.sold), item.outstanding - next.returned);
      next.price = Number.isFinite(next.price) && next.price >= 0 ? next.price : 0;
      return { ...prev, [item.id]: next };
    });
  }

  const changes = items
    .map((i) => ({ memoItemId: i.id, returnQuantity: entry(i).returned, soldQuantity: entry(i).sold, soldPriceEach: entry(i).price }))
    .filter((c) => c.returnQuantity > 0 || c.soldQuantity > 0);
  const soldCount = changes.reduce((n, c) => n + c.soldQuantity, 0);
  const returnCount = changes.reduce((n, c) => n + c.returnQuantity, 0);
  const saleTotal = Math.round(changes.reduce((n, c) => n + c.soldQuantity * c.soldPriceEach, 0) * 100) / 100;

  if (!open) {
    return (
      <div className="space-y-2">
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary min-h-[44px] text-sm">
          Record returned or sold
        </button>
        <Feedback error={null} done={done} />
      </div>
    );
  }

  return (
    <form
      action={(fd) => {
        const summary = [returnCount > 0 ? `${returnCount} returned to stock` : null, soldCount > 0 ? `${soldCount} sold for ${formatMoney(saleTotal, currency)}` : null]
          .filter(Boolean)
          .join(" and ");
        if (!window.confirm(`${appliesNow ? "Record" : "Send for approval"}: ${summary}?`)) return;
        run(fd, () => {
          setEntries({});
          setPaid("");
          setOpen(false);
        });
      }}
      className="mt-2 space-y-3 rounded-lg bg-stone-50 p-3"
    >
      <input type="hidden" name="itemReturnsJson" value={JSON.stringify(changes)} />
      <p className="text-sm text-stone-600">
        For each item, how many did the {partyWord} bring back, and how many were sold?{" "}
        {appliesNow ? "Sold pieces are recorded as a sale straight away." : "Another Owner or Admin has to approve this before stock changes and the sale is recorded."}
      </p>
      <ul className="space-y-3">
        {items.map((item) => {
          const e = entry(item);
          return (
            <li key={item.id} className="rounded-lg border border-stone-200 bg-white p-3">
              <p className="text-sm font-medium text-ink-900">
                {item.sku} — {item.name}
              </p>
              <p className="text-xs text-stone-500">{item.outstanding} still out</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div>
                  <label className="label" htmlFor={`${id}-${item.id}-r`}>
                    Returned
                  </label>
                  <input
                    id={`${id}-${item.id}-r`}
                    className={NUM}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={item.outstanding}
                    value={e.returned || ""}
                    placeholder="0"
                    onChange={(ev) => set(item, { returned: Number(ev.target.value) })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor={`${id}-${item.id}-s`}>
                    Sold
                  </label>
                  <input
                    id={`${id}-${item.id}-s`}
                    className={NUM}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={item.outstanding}
                    value={e.sold || ""}
                    placeholder="0"
                    onChange={(ev) => set(item, { sold: Number(ev.target.value) })}
                  />
                </div>
                {e.sold > 0 && (
                  <div className="col-span-2 sm:col-span-1">
                    <label className="label" htmlFor={`${id}-${item.id}-p`}>
                      Sold price each
                    </label>
                    <input
                      id={`${id}-${item.id}-p`}
                      className={NUM}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      value={e.price}
                      onChange={(ev) => set(item, { price: Number(ev.target.value) })}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {soldCount > 0 && (
        <div role="group" aria-labelledby={`${id}-sale`} className="rounded-lg border border-stone-200 bg-white p-3">
          <p id={`${id}-sale`} className="mb-2 text-sm font-medium text-ink-900">
            Sale of {soldCount} {soldCount === 1 ? "piece" : "pieces"} — total {formatMoney(saleTotal, currency)}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor={`${id}-paid`}>
                Amount paid now
              </label>
              <input
                id={`${id}-paid`}
                name="saleAmountPaid"
                className={NUM}
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                max={saleTotal}
                value={paid}
                placeholder="0"
                onChange={(ev) => setPaid(ev.target.value)}
                aria-describedby={`${id}-paid-help`}
              />
              <p id={`${id}-paid-help`} className="mt-1 text-xs text-stone-500">
                Leave empty if nothing is paid yet — the rest stays owed on the sale.
              </p>
            </div>
            <div>
              <label className="label" htmlFor={`${id}-method`}>
                Paid by
              </label>
              <select id={`${id}-method`} name="salePaymentMethod" className={NUM} defaultValue="CASH">
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
                <option value="BANK_TRANSFER">Bank transfer</option>
                <option value="MOBILE_MONEY">Mobile money</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {!appliesNow && (
        <div>
          <label className="label" htmlFor={`${id}-reason`}>
            Note for the approver (optional)
          </label>
          <input id={`${id}-reason`} className="input min-h-[44px] text-base sm:text-sm" name="reason" maxLength={300} />
        </div>
      )}
      <Feedback error={error} done={null} />
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary min-h-[44px]">
          Cancel
        </button>
        <button type="submit" className="btn-primary min-h-[44px] disabled:opacity-50" disabled={changes.length === 0 || pending}>
          {pending ? "Saving…" : appliesNow ? "Record" : "Send for approval"}
        </button>
      </div>
    </form>
  );
}
