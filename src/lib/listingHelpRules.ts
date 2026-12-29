import type { Plan } from "@prisma/client";
import { onlyFreeShop } from "./tools";

/**
 * The listing helper is counted in stones, not in presses of a button: one
 * stone is its photos with a clean background, its name, its text and its
 * captions. Trying again for the same stone is free, up to MAX_TRIES. The
 * numbers are the owner's to change, and this is the only place they are in.
 */
export const PLAN_STONES: Record<Plan, number> = { FREE: 0, STARTER: 100, BASIC: 500, PRO: 1400 };
/** While trying the whole system for free: every text costs us money. Practice accounts get as many. */
export const TRYING_STONES = 10;
/** Bought on top. They don't run out at the end of the month. */
export const EXTRA_STONES = { stones: 100, price: "$9" };
export const MAX_TRIES = 10;

/** Calendar months in UTC: "2026-12". Stones of a plan are for that month. */
export const monthOf = (now: Date) => now.toISOString().slice(0, 7);
export const nextMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

export type HelpAccount = { tools: string[]; plan: Plan; trying: boolean; grantedFree: boolean; practice: boolean };

/** Stones a month that come with what the business has now. A free shop, and one with single tools, buys them. */
export function planStones(a: HelpAccount): number {
  if (a.practice || a.trying) return TRYING_STONES;
  if (a.tools.length > 0) return 0;
  return a.grantedFree ? PLAN_STONES.PRO : PLAN_STONES[a.plan];
}

/** Stones given once to a free shop, to see what it does. LISTING_HELPER_GIFT changes the number; 0 gives none. */
export const GIFT_STONES = 3;
export function giftStones(a: HelpAccount, setting: string | undefined): number {
  const n = Number(setting?.trim() || GIFT_STONES);
  return onlyFreeShop(a.tools) && !a.trying && !a.practice && Number.isInteger(n) && n > 0 && n <= 100 ? n : 0;
}

export type HelpLeft = { plan: number; planUsed: number; extra: number; gift: number; giftUsed: number };
export type HelpSource = "PLAN" | "GIFT" | "EXTRA";

/** Which kind the next stone comes from: what runs out by itself first, what was paid for last. Null = none left. */
export function nextSource(l: HelpLeft): HelpSource | null {
  if (l.planUsed < l.plan) return "PLAN";
  if (l.giftUsed < l.gift) return "GIFT";
  return l.extra > 0 ? "EXTRA" : null;
}

export const stonesLeft = (l: HelpLeft) => Math.max(0, l.plan - l.planUsed) + Math.max(0, l.gift - l.giftUsed) + l.extra;

/** "97 of 100 stones left this month", as the seller reads it. */
export function leftWords(l: HelpLeft): string {
  const left = stonesLeft(l);
  const count = `${left} ${left === 1 ? "stone" : "stones"}`;
  if (left === 0) return "No stones left";
  if (l.plan > 0 && l.extra === 0 && l.gift <= l.giftUsed) return `${left} of ${l.plan} stones left this month`;
  if (l.plan === 0 && l.extra === 0) return `${left} free ${left === 1 ? "stone" : "stones"} left to try`;
  return `${count} left`;
}
