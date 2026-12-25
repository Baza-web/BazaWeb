import type { Plan } from "@prisma/client";
import { FREE_SHOP_PIECES, onlyFreeShop } from "./tools";

/**
 * A free shop that wants the whole system: a few free days first, once, then a
 * plan it orders. No timer ends the free days: what a business has is worked
 * out here from the dates on every request.
 */

/** What to read from Business to know what it has. */
export const ACCESS = { tools: true, plan: true, trialPlan: true, trialEndsAt: true } as const;

type Trial = { tools: string[]; trialPlan: Plan | null; trialEndsAt: Date | null };

export const onTrial = (b: Trial, now = new Date()) => onlyFreeShop(b.tools) && b.trialPlan !== null && b.trialEndsAt !== null && b.trialEndsAt > now;

/** The tools and plan a business has at this moment. Never read Business.tools or Business.plan alone to decide what somebody may open. */
export function accessNow(b: Trial & { plan: Plan }, now = new Date()): { tools: string[]; plan: Plan } {
  return onTrial(b, now) ? { tools: [], plan: b.trialPlan! } : { tools: b.tools, plan: b.plan };
}

/** Plans a shop may try by itself. Pro has parts that cost us money for every use (AI, voices), so it starts with an order. */
export const TRY_PLANS = ["STARTER", "BASIC"] as const satisfies Plan[];
export type TryPlan = (typeof TRY_PLANS)[number];
export const isTryPlan = (plan: unknown): plan is TryPlan => (TRY_PLANS as readonly unknown[]).includes(plan);

type Asker = Trial & { marketStatus: string; practiceFilledAt: Date | null };

/** Only a shop we have looked at: anybody can open one, and the whole system can send emails. */
export const mayUpgrade = (b: Asker) => onlyFreeShop(b.tools) && b.marketStatus === "APPROVED" && b.practiceFilledAt === null;
export const mayTry = (b: Asker) => mayUpgrade(b) && b.trialEndsAt === null;

/** What each plan gives a gem seller, in the order they care about it. Must stay true to FEATURE_MIN_PLAN in planLimits.ts. */
export const PLAN_GIVES: Record<"STARTER" | "BASIC" | "PRO", string[]> = {
  STARTER: [
    `Your shop with more than ${FREE_SHOP_PIECES} pieces`,
    "Stock with cost and profit",
    "QR stickers for stones and jewellery",
    "Sales, invoices and customers",
    "Booths at shows, memos and lab trips",
    "Accounts, staff hours and pay",
  ],
  BASIC: ["Everything in Starter", "Reports", "Purchasing from suppliers", "Repairs and custom orders"],
  PRO: ["Everything in Growth", "Orders and production", "WhatsApp orders", "QR codes for anything, with scan counts", "Social media posts and voices", "Tours and travel"],
};
