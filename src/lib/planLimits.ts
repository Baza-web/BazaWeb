import "server-only";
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

export async function assertBranchLimitNotReached() {
  const { grantedFree, maxBranches, label } = await currentPlanLimits();
  if (grantedFree || maxBranches === null) return;

  const count = await db.branch.count();
  if (count >= maxBranches) {
    throw new Error(
      `Your ${label} plan allows up to ${maxBranches} branch${maxBranches === 1 ? "" : "es"} — upgrade to add more.`,
    );
  }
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
