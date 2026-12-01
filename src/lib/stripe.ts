import "server-only";
import Stripe from "stripe";
import type { Plan } from "@prisma/client";

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

let cached: Stripe | null = null;

export function getStripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY isn't set — paid signup isn't configured on this deployment yet.");
  }
  if (!cached) {
    cached = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return cached;
}

/** The two plans that actually go through Stripe. FREE never touches it. */
export const PAID_PLANS = ["BASIC", "PRO"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export function isPaidPlan(plan: string): plan is PaidPlan {
  return (PAID_PLANS as readonly string[]).includes(plan);
}

function priceEnvVar(plan: PaidPlan): string {
  return plan === "BASIC" ? "STRIPE_PRICE_ID_BASIC" : "STRIPE_PRICE_ID_PRO";
}

export function priceIdForPlan(plan: PaidPlan): string {
  const envVar = priceEnvVar(plan);
  const priceId = process.env[envVar];
  if (!priceId) {
    throw new Error(`${envVar} isn't set — add the Price ID from your Stripe Dashboard and redeploy.`);
  }
  return priceId;
}

export function planForPriceId(priceId: string): Plan | null {
  if (priceId === process.env.STRIPE_PRICE_ID_BASIC) return "BASIC";
  if (priceId === process.env.STRIPE_PRICE_ID_PRO) return "PRO";
  return null;
}

/**
 * Pricing/limits shown on the public /pricing page and used to label plans
 * elsewhere (e.g. /platform-admin). Purely descriptive — the actual
 * enforcement of seat/branch limits lives in src/lib/planLimits.ts.
 */
export const PLAN_DETAILS: Record<
  Plan,
  { label: string; priceLabel: string; maxBranches: number | null; maxStaff: number | null; blurb: string }
> = {
  FREE: {
    label: "Free",
    priceLabel: "$0",
    maxBranches: 1,
    maxStaff: 2,
    blurb: "Inventory, Sales, Customers, Accounting, Staff/HR — everything you need to try it for real.",
  },
  BASIC: {
    label: "Basic",
    priceLabel: "$29/mo",
    maxBranches: 3,
    maxStaff: 10,
    blurb: "Everything in Free, plus Reports, Purchasing, and Repairs & Custom Orders. Up to 3 branches.",
  },
  PRO: {
    label: "Pro",
    priceLabel: "$79/mo",
    maxBranches: null,
    maxStaff: null,
    blurb:
      "Everything in Basic, plus Creative Hub, Voice Studio, QR Management, Travel & Experiences, Orders Handling/Production, and WhatsApp — unlimited branches and staff.",
  },
};
