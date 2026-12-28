import "server-only";
import { planAllowsFeature, type PlanFeature } from "./planFeatures";
export type { PlanFeature } from "./planFeatures";
import { db } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";
import { PLAN_DETAILS } from "./stripe";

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
    select: { plan: true, grantedFree: true },
  });
  return { ...PLAN_DETAILS[business.plan], grantedFree: business.grantedFree };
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

/**
 * Per-plan FEATURE gating (as opposed to the seat/branch COUNT limits
 * above) — matches exactly what /pricing's FEATURE_ROWS advertises, so a
 * Starter subscriber can't reach Basic/Pro-only modules and a Basic
 * subscriber can't reach Pro-only ones. Checked for display in a layout.tsx for every
 * gated top-level route (reports/purchasing/repairs/creative/qr/travel/
 * orders/whatsapp-orders) so it covers every nested page underneath
 * automatically, not just the top-level nav entry — nav visibility was
 * never access control (see this repo's own CLAUDE.md on that exact bug
 * class). grantedFree bypasses this the same as the seat/branch limits.
 */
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
    select: { plan: true, grantedFree: true },
  });
  return planAllowsFeature(business, feature);
}

/** Server Actions are independent requests: their enclosing layout is not an authorization boundary.
 * Deliberately re-read the current business tier on every protected action, so an already-open
 * page or signed session never retains a feature after a downgrade. Keep existing RBAC checks too.
 */
export async function assertPlanFeature(feature: PlanFeature): Promise<void> {
  if (!(await hasPlanFeature(feature))) throw new Error("Plan feature unavailable");
}
