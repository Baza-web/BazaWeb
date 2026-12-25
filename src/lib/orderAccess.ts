import type { Prisma } from "@prisma/client";
import type { ActiveSession } from "./auth";
import { hasPlanFeature } from "./planLimits";
import { canManageOrdersScoped, canPerformQCInspection, isCompanyWide } from "./rbac";

/**
 * The orders this person may open, as a filter: the same rule as the order's
 * own page. Null when their business doesn't have Orders, by plan or by tool.
 */
export async function ordersTheyCanOpen(session: ActiveSession): Promise<Prisma.OrderWhereInput | null> {
  if (!(await hasPlanFeature("orders"))) return null;
  const branch: Prisma.OrderWhereInput = isCompanyWide(session.roles) ? {} : { OR: [{ branchId: null }, { branchId: session.branchId }] };
  const theirs: Prisma.OrderWhereInput =
    canManageOrdersScoped(session.roles) || canPerformQCInspection(session.roles)
      ? {}
      : { OR: [{ primaryStaffId: session.staffId }, { supportingStaff: { some: { id: session.staffId } } }] };
  return { AND: [branch, theirs] };
}
