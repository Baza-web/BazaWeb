import type { MarketOrderStatus } from "@prisma/client";

/**
 * What the marketplace says about a seller, and who may say it. Plain rules
 * and words without a database; saving is in src/lib/marketTrust.ts. Every
 * sentence a buyer reads says exactly what was done and no more: we look at
 * who sells, never at the stones.
 */

// --- Checked seller ----------------------------------------------------------

/** What the platform owner can have seen for themselves. `needed` = without it there is no badge. */
export const SELLER_CHECKS = [
  { key: "IDENTITY", needed: true, mine: "I have seen the owner's ID or company papers", buyers: "We have seen the owner's ID or company papers." },
  { key: "CONTACT", needed: true, mine: "I have spoken with them on their WhatsApp number", buyers: "We have spoken with them on their WhatsApp number." },
  { key: "LICENCE", needed: false, mine: "I have seen a valid gem dealer's licence", buyers: "We have seen their gem dealer's licence." },
] as const;

export const isCheckedSeller = (checks: readonly string[]) => SELLER_CHECKS.every((c) => !c.needed || checks.includes(c.key));
/** What buyers read. Nothing until the badge is earned: half a check would look like a whole one. */
export const checksForBuyers = (checks: readonly string[]) => (isCheckedSeller(checks) ? SELLER_CHECKS.filter((c) => checks.includes(c.key)).map((c) => c.buyers) : []);
export const CHECK_LIMIT = "This is about the seller. We haven't tested the pieces.";

// --- Sending a piece back ----------------------------------------------------

export type ReturnRules = { returnDays: number | null; returnShopPays: boolean; returnNote: string | null };
export const RETURN_DAYS = [0, 3, 7, 14, 30] as const;
export const RETURN_NOTE_LENGTH = 300;

/** The shop's promise, said to the buyer. */
export function returnWords({ returnDays, returnShopPays }: Omit<ReturnRules, "returnNote">): string {
  if (returnDays === null) return "This shop hasn't said whether it takes a piece back. Ask before you pay.";
  if (returnDays === 0) return "This shop doesn't take a piece back because you changed your mind.";
  return `You can send it back within ${returnDays} days of getting it, and the shop returns the price. ${returnShopPays ? "The shop pays" : "You pay"} for the parcel back.`;
}

/** The promise as one word to send along with an order, to notice that it changed while the buyer was reading. */
export const returnPromise = ({ returnDays, returnShopPays, returnNote }: ReturnRules) => JSON.stringify([returnDays, returnShopPays, returnNote]);

/** The last day to ask, once the piece has arrived. Null when there is none, or it is over. */
export function returnUntil(o: { returnDays: number | null; receivedAt: Date | null }, now = new Date()): Date | null {
  if (!o.returnDays || !o.receivedAt) return null;
  const until = new Date(o.receivedAt.getTime() + o.returnDays * DAY);
  return until > now ? until : null;
}

// --- Reviews -----------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
export const REVIEW_LENGTH = 1000;
/** After this long without the piece, a buyer whose money arrived may say so. */
export const LATE_DAYS = 21;
export const STARS = [5, 4, 3, 2, 1] as const;
export const STAR_WORDS: Record<number, string> = { 5: "Very good", 4: "Good", 3: "All right", 2: "Not good", 1: "Bad" };

/**
 * Only about an order that really happened: the piece has arrived; or the shop
 * has the money and it still hasn't come; or the shop took the money and then
 * cancelled. A shop can't keep a bad review away by leaving an order open.
 */
export function mayReview(o: { status: MarketOrderStatus; paidAt: Date | null; sentAt: Date | null }, now = new Date()): boolean {
  if (o.status === "RECEIVED") return true;
  if (o.status === "CANCELLED") return o.paidAt !== null;
  if (o.status !== "ACCEPTED" && o.status !== "SENT") return false;
  const since = o.sentAt ?? o.paidAt;
  return since !== null && now.getTime() - since.getTime() >= LATE_DAYS * DAY;
}

export type Rating = { average: number; count: number };
/** How much of the nth star is filled, in percent: 4.5 is four and a half stars, never five. Same rounding as the words beside it. */
export const starFill = (average: number, n: number) => Math.round(Math.min(1, Math.max(0, Number(average.toFixed(1)) - (n - 1))) * 100);
/** "4.7 of 5, from 12 buyers". */
export const ratingWords = ({ average, count }: Rating) => `${average.toFixed(1)} of 5, from ${count} ${count === 1 ? "review" : "reviews"}`;

// --- "Something is wrong with this piece" ------------------------------------

export const REPORT_LENGTH = 1000;
export const REPORT_REASONS = [
  { key: "NOT_AS_SAID", label: "It isn't what the seller says", help: "For example a treatment that isn't told, a lab-grown stone, or a wrong report." },
  { key: "STOLEN_PICTURE", label: "The pictures or words are taken from somebody else", help: "" },
  { key: "NOT_ALLOWED", label: "It shouldn't be sold at all", help: "For example stolen goods, ivory, or a copy of a brand." },
  { key: "SELLER", label: "The seller behaves strangely", help: "For example asks for a password, a card number or money before agreeing." },
  { key: "OTHER", label: "Something else", help: "" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["key"];
export const reportReason = (key: unknown) => REPORT_REASONS.find((r) => r.key === key) ?? null;
