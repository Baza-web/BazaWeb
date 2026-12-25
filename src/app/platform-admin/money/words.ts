import type { Fee, Totals } from "@/lib/clientMoney";
import { dayValue, daysBetween, showDay, today, type Every } from "@/lib/clientMoneyMath";
import { formatMoney } from "@/lib/utils";

export const PER: Record<Every, string> = { MONTH: "a month", YEAR: "a year", ONCE: "one time" };
const UNIT: Record<Every, string> = { MONTH: "month", YEAR: "year", ONCE: "" };
export const timeOf = (every: Every, n: number) => (every === "ONCE" ? "One time" : `${n} ${UNIT[every]}${n === 1 ? "" : "s"}`);

export const price = (fee: Pick<Fee, "amount" | "currency" | "every">) => `${formatMoney(fee.amount, fee.currency)} ${PER[fee.every]}`;
export const showTotals = (totals: Totals) => (totals.length === 0 ? ["0"] : totals.map((t) => formatMoney(t.amount, t.currency)));

export function standing(fee: Fee): { label: string; tone: string } {
  if (fee.state === "ended") return { label: `Ended ${showDay(fee.endedOn!)}`, tone: "bg-stone-100 text-stone-700" };
  if (fee.state === "paid") return { label: "Paid", tone: "bg-green-50 text-green-800" };
  const due = fee.nextDue!;
  if (fee.state === "late") {
    const days = daysBetween(due, today());
    return { label: `Late by ${days} ${days === 1 ? "day" : "days"}`, tone: "bg-red-50 text-red-700" };
  }
  if (fee.state === "soon") return { label: dayValue(due) === dayValue(today()) ? "Due today" : `Due ${showDay(due)}`, tone: "bg-amber-50 text-amber-900" };
  return { label: `Next ${showDay(due)}`, tone: "bg-green-50 text-green-800" };
}

/** What the reminder says. The owner reads it in WhatsApp or email and sends it. */
export function reminder(fee: Fee, from: string): string {
  const hello = fee.client.contactName ? `Hello ${fee.client.contactName}` : "Hello";
  const amount = formatMoney(Math.max(fee.owed, fee.amount), fee.currency);
  const when = fee.state === "late" ? `was due on ${showDay(fee.nextDue!)}` : `is due on ${showDay(fee.nextDue!)}`;
  const several = fee.behind > 1 ? ` (${timeOf(fee.every, fee.behind)})` : "";
  return `${hello}, a friendly reminder from ${from}: the payment for ${fee.what}, ${amount}${several}, ${when}. If you have already paid, please tell me and ignore this. Thank you!`;
}
