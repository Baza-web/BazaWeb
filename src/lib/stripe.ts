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

/**
 * The plans that actually go through Stripe and are offered on the public
 * /pricing + /signup pages. FREE never touches Stripe — it's only reachable
 * via /platform-admin (manual provisioning or the "Free (comped)" grant).
 */
export const PAID_PLANS = ["STARTER", "BASIC", "PRO"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export function isPaidPlan(plan: string): plan is PaidPlan {
  return (PAID_PLANS as readonly string[]).includes(plan);
}

/** Every paid signup starts with this many days free (card required — see src/app/signup/actions.ts). */
export const TRIAL_DAYS = 7;

const PRICE_ENV_VARS: Record<PaidPlan, string> = {
  STARTER: "STRIPE_PRICE_ID_STARTER",
  BASIC: "STRIPE_PRICE_ID_BASIC",
  PRO: "STRIPE_PRICE_ID_PRO",
};

export function priceIdForPlan(plan: PaidPlan): string {
  const envVar = PRICE_ENV_VARS[plan];
  const priceId = process.env[envVar];
  if (!priceId) {
    throw new Error(`${envVar} isn't set — add the Price ID from your Stripe Dashboard and redeploy.`);
  }
  return priceId;
}

export function planForPriceId(priceId: string): Plan | null {
  for (const plan of PAID_PLANS) {
    if (priceId === process.env[PRICE_ENV_VARS[plan]]) return plan;
  }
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
    blurb: "Manually granted via /platform-admin — not offered on public signup.",
  },
  STARTER: {
    label: "Starter",
    priceLabel: "$9/mo",
    maxBranches: 1,
    maxStaff: 2,
    blurb: "Inventory, Sales, Customers, Accounting, Staff/HR — everything you need to run one branch.",
  },
  BASIC: {
    label: "Growth",
    priceLabel: "$49/mo",
    maxBranches: 3,
    maxStaff: 10,
    blurb: "Everything in Starter, plus Reports, Purchasing, and Repairs & Custom Orders. Up to 3 branches.",
  },
  PRO: {
    label: "Pro",
    priceLabel: "$129/mo",
    maxBranches: null,
    maxStaff: null,
    blurb:
      "Everything in Growth, plus Creative Hub, Voice Studio, QR Management, Travel & Experiences, Orders Handling/Production, and WhatsApp — unlimited branches and staff.",
  },
};
