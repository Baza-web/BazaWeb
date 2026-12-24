import { Money } from "@/components/CurrencyProvider";
import Link from "next/link";
import { ArrowCounterClockwise, CheckCircle, Handshake, HourglassMedium, ShoppingBagOpen, X } from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import { RecordReturnForm } from "@/components/RecordReturnForm";
import { reviewMemoEditRequest } from "@/app/(app)/brokers/actions";
import { memoOutstanding, MEMO_STATUS_LABELS, type MemoSettleLine, type MemoStatusValue } from "@/lib/memoMath";
import { formatDate, formatDateTime } from "@/lib/utils";

/**
 * Memo cards shared by the broker page and the buyers' memo page, so a memo
 * looks and behaves the same whoever it went to.
 */

const STATUS_STYLE: Record<MemoStatusValue, { cls: string; icon: Icon }> = {
  OPEN: { cls: "bg-amber-100 text-amber-800", icon: HourglassMedium },
  PARTIALLY_RETURNED: { cls: "bg-blue-100 text-blue-800", icon: ArrowCounterClockwise },
  RETURNED: { cls: "bg-green-100 text-green-800", icon: CheckCircle },
  CLOSED: { cls: "bg-stone-200 text-stone-800", icon: ShoppingBagOpen },
};

/** Status is always the words plus an icon — the colour is decoration only. */
export function MemoStatusBadge({ status }: { status: MemoStatusValue }) {
  const { cls, icon: Glyph } = STATUS_STYLE[status];
  return (
    <span className={`badge inline-flex items-center gap-1 ${cls}`}>
      <Glyph size={13} weight="bold" aria-hidden="true" />
      {MEMO_STATUS_LABELS[status]}
    </span>
  );
}

type MemoLine = {
  id: string;
  quantity: number;
  returnedQuantity: number;
  soldQuantity: number;
  valueEach: number;
  inventoryItem: { id: string; sku: string; name: string };
};
type PendingRequest = { id: string; requestedById: string; itemReturns: unknown; reason: string | null; createdAt: Date; requestedBy: { name: string } };
export type MemoCardData = {
  id: string;
  memoNumber: string;
  status: MemoStatusValue;
  issuedAt: Date;
  expectedReturnAt: Date | null;
  notes: string | null;
  items: MemoLine[];
  editRequests: PendingRequest[];
  /** Shown as the card's heading on pages that mix several people's memos. */
  partyName?: string;
};

function describe(changes: MemoSettleLine[]) {
  const returned = changes.reduce((s, r) => s + (r.returnQuantity ?? 0), 0);
  const sold = changes.reduce((s, r) => s + (r.soldQuantity ?? 0), 0);
  return [returned > 0 ? `${returned} returned` : null, sold > 0 ? `${sold} sold` : null].filter(Boolean).join(" and ") || "a note change";
}

export function MemoPendingList({ memos, staffId }: { memos: MemoCardData[]; staffId: string }) {
  const pending = memos.flatMap((memo) => memo.editRequests.map((req) => ({ memo, req })));
  if (pending.length === 0) return null;
  return (
    <div className="card border-2 border-amber-200">
      <h2 className="section-title mb-3 flex items-center gap-2 text-amber-800">
        <ArrowCounterClockwise size={18} aria-hidden="true" />
        Pending approval
      </h2>
      <ul className="space-y-3">
        {pending.map(({ memo, req }) => {
          const isOwnRequest = req.requestedById === staffId;
          return (
            <li key={req.id} className="rounded-lg bg-amber-50 p-3">
              <p className="text-sm">
                <span className="font-medium">{req.requestedBy.name}</span> proposed {describe(req.itemReturns as MemoSettleLine[])} on{" "}
                <span className="font-medium">{memo.memoNumber}</span>
                {memo.partyName ? ` (${memo.partyName})` : ""}
                {req.reason ? ` — "${req.reason}"` : ""}
              </p>
              <p className="text-xs text-stone-500">Requested {formatDateTime(req.createdAt)}</p>
              {isOwnRequest ? (
                <p className="mt-2 text-xs italic text-stone-500">
                  Waiting for another Owner/Admin to review — you can&apos;t approve your own request.
                </p>
              ) : (
                <div className="mt-2 flex gap-2">
                  <form action={reviewMemoEditRequest.bind(null, req.id)}>
                    <input type="hidden" name="decision" value="APPROVED" />
                    <button type="submit" className="btn-secondary min-h-[44px] text-sm">
                      <CheckCircle size={14} aria-hidden="true" />
                      Approve
                    </button>
                  </form>
                  <form action={reviewMemoEditRequest.bind(null, req.id)}>
                    <input type="hidden" name="decision" value="REJECTED" />
                    <button type="submit" className="btn-danger min-h-[44px] text-sm">
                      <X size={14} aria-hidden="true" />
                      Reject
                    </button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function MemoHistory({
  memos,
  partyWord,
  appliesNow,
  emptyText,
}: {
  memos: MemoCardData[];
  partyWord: "broker" | "buyer";
  /** Owner: changes apply at once. Admin: they go to another Owner/Admin for approval. */
  appliesNow: boolean;
  emptyText: string;
}) {
  return (
    <div className="space-y-4">
      <h2 className="section-title flex items-center gap-2">
        <Handshake size={18} className="text-brand-500" aria-hidden="true" />
        Memo history
      </h2>
      {memos.length === 0 && <p className="card text-sm text-stone-500">{emptyText}</p>}
      {memos.map((memo) => {
        const hasOutstanding = memo.items.some((i) => memoOutstanding(i) > 0);
        const hasPending = memo.editRequests.length > 0;
        return (
          <div key={memo.id} className="card">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-ink-900">
                  {memo.partyName ? `${memo.partyName} · ` : ""}
                  {memo.memoNumber}
                </p>
                <p className="text-xs text-stone-500">
                  Issued {formatDate(memo.issuedAt)}
                  {memo.expectedReturnAt ? ` · Expected back ${formatDate(memo.expectedReturnAt)}` : ""}
                </p>
              </div>
              <MemoStatusBadge status={memo.status} />
            </div>

            {/* Phones: one block per item, nothing to scroll sideways. */}
            <ul className="divide-y divide-stone-100 md:hidden print:hidden">
              {memo.items.map((item) => (
                <li key={item.id} className="py-2 text-sm">
                  <Link href={`/inventory/${item.inventoryItem.id}`} className="font-medium text-brand-700 hover:underline">
                    {item.inventoryItem.sku}
                  </Link>{" "}
                  <span className="text-ink-900">{item.inventoryItem.name}</span>
                  <dl className="mt-1 grid grid-cols-4 gap-x-2 text-xs text-stone-500">
                    {(
                      [
                        ["Taken", item.quantity],
                        ["Returned", item.returnedQuantity],
                        ["Sold", item.soldQuantity],
                        ["Still out", memoOutstanding(item)],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd className="text-sm font-medium tabular-nums text-ink-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-1 text-xs text-stone-500">Value each <Money amount={item.valueEach} /></p>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto md:block print:block">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">Stock no</th>
                    <th scope="col">Item</th>
                    <th scope="col">Taken</th>
                    <th scope="col">Returned</th>
                    <th scope="col">Sold</th>
                    <th scope="col">Still out</th>
                    <th scope="col">Value each</th>
                  </tr>
                </thead>
                <tbody>
                  {memo.items.map((item) => (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap">
                        <Link href={`/inventory/${item.inventoryItem.id}`} className="font-medium text-brand-700 hover:underline print:text-inherit">
                          {item.inventoryItem.sku}
                        </Link>
                      </td>
                      <td>{item.inventoryItem.name}</td>
                      <td className="tabular-nums">{item.quantity}</td>
                      <td className="tabular-nums">{item.returnedQuantity}</td>
                      <td className="tabular-nums">{item.soldQuantity}</td>
                      <td className="tabular-nums">{memoOutstanding(item)}</td>
                      <td className="whitespace-nowrap tabular-nums"><Money amount={item.valueEach} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {memo.notes && <p className="mt-2 text-sm text-stone-500">{memo.notes}</p>}

            {hasOutstanding && !hasPending && (
              <div className="mt-3 print:hidden">
                <RecordReturnForm
                  memoId={memo.id}
                  partyWord={partyWord}
                  appliesNow={appliesNow}
                  items={memo.items
                    .filter((i) => memoOutstanding(i) > 0)
                    .map((i) => ({ id: i.id, name: i.inventoryItem.name, sku: i.inventoryItem.sku, outstanding: memoOutstanding(i), valueEach: i.valueEach }))}
                />
              </div>
            )}
            {hasPending && <p className="mt-3 text-xs text-amber-800">A change is already waiting for approval on this memo — see above.</p>}
          </div>
        );
      })}
    </div>
  );
}
