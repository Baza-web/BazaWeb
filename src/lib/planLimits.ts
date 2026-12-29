import "server-only";
import type { Plan } from "@prisma/client";
import { db, unscopedDb } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";
import { PLAN_DETAILS } from "./stripe";
import { canOpen } from "./tools";
import { ACCESS, accessNow } from "./upgradeRules";

/**
 * Refuses to add a branch/staff row past the current plan's limit (see
 * PLAN_DETAILS). Business.grantedFree is checked FIRST and bypasses this
 * entirely when true — lifetime free access must never be seat-limited,
 * regardless of which plan tier it was granted on (see that field's own
 * doc comment in prisma/schema.prisma and the hard requirement recorded
 * against task #201).
 *
 * A null max (Pro) is unlimited. A business that's already over a lower
 * tier's limit (e.g. downgraded, or granted a tier manually that doesn't
 * match its real branch/staff count) is never touched here — this only
 * blocks *new* creation, exactly like every other limit in this codebase
 * (period lock, stock status gates) blocks new activity without altering
 * existing data.
 */
async function currentPlanLimits() {
  const businessId = await requireCurrentBusinessId();
  const business = await db.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { grantedFree: true, ...ACCESS },
  });
  return { ...PLAN_DETAILS[accessNow(business).plan], grantedFree: business.grantedFree };
}

/** Returns the error message instead of throwing — see staffLimitError's own note on why a thrown Error here would lose its message in production. */
export async function branchLimitError(): Promise<string | null> {
  const { grantedFree, maxBranches, label } = await currentPlanLimits();
  if (grantedFree || maxBranches === null) return null;

  const count = await db.branch.count();
  if (count >= maxBranches) {
    return `Your ${label} plan allows up to ${maxBranches} branch${maxBranches === 1 ? "" : "es"} — upgrade to add more.`;
  }
  return null;
}

/** Returns the error message instead of throwing, for call sites (like createStaff) that redirect with a ?error= param rather than letting an Error surface as a generic error boundary. */
export async function staffLimitError(): Promise<string | null> {
  const { grantedFree, maxStaff, label } = await currentPlanLimits();
  if (grantedFree || maxStaff === null) return null;

  const count = await db.staff.count({ where: { active: true } });
  if (count >= maxStaff) {
    return `Your ${label} plan allows up to ${maxStaff} active staff member${maxStaff === 1 ? "" : "s"} — upgrade to add more.`;
  }
  return null;
}

/** The same limit where nobody is signed in yet: a shop login made with its link (src/lib/shopInvites.ts). */
export async function roomForStaff(businessId: string): Promise<boolean> {
  const [business, count] = await Promise.all([
    unscopedDb.business.findUniqueOrThrow({ where: { id: businessId }, select: { grantedFree: true, ...ACCESS } }),
    unscopedDb.staff.count({ where: { businessId, active: true } }),
  ]);
  const { maxStaff } = PLAN_DETAILS[accessNow(business).plan];
  return business.grantedFree || maxStaff === null || count < maxStaff;
}

/**
 * Per-plan FEATURE gating (as opposed to the seat/branch COUNT limits
 * above) — matches exactly what /pricing's FEATURE_ROWS advertises, so a
 * Starter subscriber can't reach Basic/Pro-only modules and a Basic
 * subscriber can't reach Pro-only ones. Checked in a layout.tsx for every
 * gated top-level route (reports/purchasing/repairs/creative/qr/travel/
 * orders/whatsapp-orders) so it covers every nested page underneath
 * automatically, not just the top-level nav entry — nav visibility was
 * never access control (see this repo's own CLAUDE.md on that exact bug
 * class). grantedFree bypasses this the same as the seat/branch limits.
 */
export type PlanFeature = "reports" | "purchasing" | "repairs" | "creative" | "qr" | "travel" | "orders" | "whatsapp";

const FEATURE_MIN_PLAN: Record<PlanFeature, Plan[]> = {
  reports: ["BASIC", "PRO"],
  purchasing: ["BASIC", "PRO"],
  repairs: ["BASIC", "PRO"],
  creative: ["PRO"],
  qr: ["PRO"],
  travel: ["PRO"],
  orders: ["PRO"],
  whatsapp: ["PRO"],
};

/** A business with single tools has a feature when one of its tools includes it; its plan doesn't matter. */
const FEATURE_PATH: Record<PlanFeature, string> = {
  reports: "/reports",
  purchasing: "/purchasing",
  repairs: "/repairs",
  creative: "/creative",
  qr: "/qr",
  travel: "/travel",
  orders: "/orders",
  whatsapp: "/whatsapp-orders",
};

export const FEATURE_MIN_PLAN_LABEL: Record<PlanFeature, string> = {
  reports: "Growth",
  purchasing: "Growth",
  repairs: "Growth",
  creative: "Pro",
  qr: "Pro",
  travel: "Pro",
  orders: "Pro",
  whatsapp: "Pro",
};

export async function hasPlanFeature(feature: PlanFeature): Promise<boolean> {
  const businessId = await requireCurrentBusinessId();
  const business = await db.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { grantedFree: true, ...ACCESS },
  });
  const { tools, plan } = accessNow(business);
  if (tools.length > 0) return canOpen(tools, FEATURE_PATH[feature]);
  if (business.grantedFree) return true;
  return FEATURE_MIN_PLAN[feature].includes(plan);
}
