/**
 * What a client of the group's systems pays, and when. Client-safe: no database.
 *
 * Days are stored as midnight UTC and mean a calendar day where the owner is.
 * When the next payment is due is never stored: it is the first due day plus
 * what has been paid for. So a cancelled payment puts it right by itself.
 */
export const EVERY = { MONTH: "Every month", YEAR: "Every year", ONCE: "One time" } as const;
export type Every = keyof typeof EVERY;
export const isEvery = (value: unknown): value is Every => typeof value === "string" && Object.hasOwn(EVERY, value);

export const METHODS = ["Bank transfer", "Cash", "Card", "Online payment", "Other"] as const;

export type Terms = { every: Every; firstDueOn: Date; endedOn: Date | null };
export type MoneyState = "late" | "soon" | "ok" | "paid" | "ended";

const DAY_MS = 86_400_000;
const SOON_DAYS = 7;
const TIME_ZONE = process.env.NEXT_PUBLIC_TIMEZONE || "Asia/Colombo";

export const today = (now = new Date()) => new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now)}T00:00:00Z`);
export const dayValue = (day: Date) => day.toISOString().slice(0, 10);
export const showDay = (day: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(day);
export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS);

/** A real calendar day as a date box sends it, or null. 2027-02-30 is not one. */
export function readDay(value: unknown): Date | null {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(day.getTime()) || dayValue(day) !== value ? null : day;
}

/** Counted from the first day each time, so 31 January gives 28 February and then 31 March. */
function addMonths(day: Date, months: number): Date {
  const month = day.getUTCMonth() + months;
  const last = new Date(Date.UTC(day.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(day.getUTCFullYear(), month, Math.min(day.getUTCDate(), last)));
}

/** The day the payment after `paid` earlier ones is due. */
export const dueDay = (terms: Pick<Terms, "every" | "firstDueOn">, paid: number) => (terms.every === "ONCE" ? terms.firstDueOn : addMonths(terms.firstDueOn, paid * (terms.every === "YEAR" ? 12 : 1)));

/** `paid`: how many months, years or (one time) times have been paid for. `behind`: how many payments are past their day. */
export function moneyState(terms: Terms, paid: number, now = today()): { state: MoneyState; nextDue: Date | null; behind: number } {
  if (terms.endedOn) return { state: "ended", nextDue: null, behind: 0 };
  if (terms.every === "ONCE" && paid > 0) return { state: "paid", nextDue: null, behind: 0 };
  const nextDue = dueDay(terms, paid);
  let behind = 0;
  if (nextDue < now) behind = 1;
  if (terms.every !== "ONCE") while (behind > 0 && dueDay(terms, paid + behind) < now) behind++;
  return { state: behind ? "late" : daysBetween(now, nextDue) <= SOON_DAYS ? "soon" : "ok", nextDue, behind };
}

/** The days a payment covers, for its receipt. Null for a one-time price. */
export function covers(terms: Pick<Terms, "every" | "firstDueOn">, paidBefore: number, periods: number): { from: Date; to: Date } | null {
  if (terms.every === "ONCE") return null;
  return { from: dueDay(terms, paidBefore), to: new Date(dueDay(terms, paidBefore + periods).getTime() - DAY_MS) };
}

/** What it brings in per month. A one-time price brings in nothing every month. */
export const perMonth = (amount: number, every: Every) => (every === "ONCE" ? 0 : every === "YEAR" ? amount / 12 : amount);

/** How WhatsApp wants a number: digits with the country code. Null when the country can't be known. */
export function whatsappDigits(phone: string | null): string | null {
  const typed = (phone ?? "").trim();
  const digits = typed.replace(/\D/g, "").replace(/^00/, "");
  return /^[1-9]\d{8,14}$/.test(digits) && (typed.startsWith("+") || typed.startsWith("00") || digits.length >= 11) ? digits : null;
}

export const receiptNumber = (n: number) => `R-${String(n).padStart(5, "0")}`;
