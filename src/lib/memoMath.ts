/**
 * Memo (consignment out) arithmetic — pure, unit-tested
 * (src/lib/__tests__/memoMath.test.ts). A memo line's pieces are, at any
 * moment, in exactly one of three places:
 *
 *   still out      = quantity − returnedQuantity − soldQuantity
 *   came back      = returnedQuantity
 *   kept and paid  = soldQuantity
 */
export type MemoLineQty = { quantity: number; returnedQuantity: number; soldQuantity: number };

export type MemoStatusValue = "OPEN" | "PARTIALLY_RETURNED" | "RETURNED" | "CLOSED";

/** Memos with pieces still out — use for every "who has it" query. */
export const OPEN_MEMO_STATUSES: MemoStatusValue[] = ["OPEN", "PARTIALLY_RETURNED"];

export function memoOutstanding(line: MemoLineQty) {
  return Math.max(line.quantity - line.returnedQuantity - line.soldQuantity, 0);
}

/**
 * OPEN: nothing has happened yet. PARTIALLY_RETURNED: some pieces are back or
 * sold, some still out. RETURNED: everything came back. CLOSED: nothing is
 * out any more and at least one piece was sold.
 */
export function memoStatusFor(lines: MemoLineQty[]): MemoStatusValue {
  const out = lines.reduce((s, l) => s + memoOutstanding(l), 0);
  const returned = lines.reduce((s, l) => s + l.returnedQuantity, 0);
  const sold = lines.reduce((s, l) => s + l.soldQuantity, 0);
  if (out > 0) return returned + sold > 0 ? "PARTIALLY_RETURNED" : "OPEN";
  return sold > 0 ? "CLOSED" : "RETURNED";
}

export const MEMO_STATUS_LABELS: Record<MemoStatusValue, string> = {
  OPEN: "Out",
  PARTIALLY_RETURNED: "Partly settled",
  RETURNED: "All returned",
  CLOSED: "Closed (sold)",
};

export type MemoSettleLine = { memoItemId: string; returnQuantity: number; soldQuantity?: number; soldPriceEach?: number };

/** Returns an error message, or null when the return/sold quantities fit what is still out. */
export function checkMemoSettle(line: MemoLineQty, change: { returnQuantity: number; soldQuantity: number }): string | null {
  const whole = (n: number) => Number.isInteger(n) && n >= 0;
  if (!whole(change.returnQuantity) || !whole(change.soldQuantity)) return "Quantities must be whole numbers, zero or more.";
  const out = memoOutstanding(line);
  if (change.returnQuantity + change.soldQuantity > out) {
    return `Only ${out} still out on this line — returned plus sold can't be more than that.`;
  }
  return null;
}

/**
 * What an item's status should be once its memo lines changed: pieces in the
 * shop win (IN_STOCK), then pieces still out (CONSIGNMENT), and only when
 * nothing is left anywhere is it SOLD.
 */
export function itemStatusAfterMemo(shopQuantity: number, stillOutEverywhere: number): "IN_STOCK" | "CONSIGNMENT" | "SOLD" {
  if (shopQuantity > 0) return "IN_STOCK";
  return stillOutEverywhere > 0 ? "CONSIGNMENT" : "SOLD";
}
