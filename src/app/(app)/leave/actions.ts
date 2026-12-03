"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canReviewLeave, canManageStaffScoped, isCompanyWide } from "@/lib/rbac";
import { notifyStaff } from "@/lib/notifications";
import { logActivity } from "@/lib/activityLog";
import { requireCurrentBusinessId } from "@/lib/tenantContext";

const createSchema = z
  .object({
    type: z.enum(["SICK", "VACATION", "PERSONAL", "OTHER"]),
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    reason: z.string().optional(),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: "End date must be on or after the start date",
    path: ["endDate"],
  });

export async function createLeaveRequest(formData: FormData) {
  const session = await requireSessionOrRedirect();

  const parsed = createSchema.parse({
    type: formData.get("type"),
    startDate: formData.get("startDate"),
    endDate: formData.get("endDate"),
    reason: formData.get("reason") || undefined,
  });

  const leaveRequest = await db.leaveRequest.create({
    data: { ...parsed, staffId: session.staffId, businessId: await requireCurrentBusinessId() },
  });

  await logActivity(session, {
    action: "Requested leave",
    entityType: "LEAVE",
    entityId: leaveRequest.id,
    entityLabel: session.name,
    summary: `${session.name} requested ${parsed.type.toLowerCase()} leave (${parsed.startDate.toDateString()} – ${parsed.endDate.toDateString()})`,
  });

  const reviewers = await db.staff.findMany({
    where: {
      active: true,
      OR: [{ branchId: session.branchId, role: "MANAGER" }, { role: { in: ["OWNER", "ADMIN"] } }],
    },
  });
  await Promise.all(
    reviewers
      .filter((r) => r.id !== session.staffId)
      .map((r) =>
        notifyStaff(
          r.id,
          "LEAVE_REQUESTED",
          "New leave request",
          `${session.name} requested ${parsed.type.toLowerCase()} leave.`,
          "/leave",
        ),
      ),
  );

  revalidatePath("/leave");
}

const entitlementSchema = z.object({
  type: z.enum(["SICK", "VACATION", "PERSONAL", "OTHER"]),
  year: z.coerce.number().int().min(2020),
  daysAllotted: z.coerce.number().min(0),
});

export async function setLeaveEntitlement(staffId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageStaffScoped(session.roles)) throw new Error("Forbidden");

  const staff = await db.staff.findUniqueOrThrow({ where: { id: staffId } });
  if (!isCompanyWide(session.roles) && staff.branchId !== session.branchId) throw new Error("Forbidden");

  const parsed = entitlementSchema.parse({
    type: formData.get("type"),
    year: formData.get("year"),
    daysAllotted: formData.get("daysAllotted"),
  });

  await db.leaveEntitlement.upsert({
    where: { staffId_type_year: { staffId, type: parsed.type, year: parsed.year } },
    create: { staffId, ...parsed, businessId: await requireCurrentBusinessId() },
    update: { daysAllotted: parsed.daysAllotted },
  });

  await logActivity(session, {
    action: "Set leave entitlement",
    entityType: "LEAVE",
    entityId: staffId,
    entityLabel: staff.name,
    summary: `Set ${staff.name}'s ${parsed.type.toLowerCase()} leave entitlement for ${parsed.year} to ${parsed.daysAllotted} days`,
  });

  revalidatePath(`/staff/${staffId}`);
}

const decisionSchema = z.enum(["APPROVED", "REJECTED"]);

export async function reviewLeaveRequest(requestId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canReviewLeave(session.roles)) throw new Error("Forbidden");

  const decision = decisionSchema.parse(formData.get("decision"));

  const request = await db.leaveRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: { staff: true },
  });

  if (!isCompanyWide(session.roles) && request.staff.branchId !== session.branchId) {
    throw new Error("Forbidden");
  }

  await db.leaveRequest.update({
    where: { id: requestId },
    data: { status: decision, reviewedById: session.staffId, reviewedAt: new Date() },
  });

  await notifyStaff(
    request.staffId,
    "LEAVE_DECIDED",
    `Leave request ${decision.toLowerCase()}`,
    `${session.name} ${decision === "APPROVED" ? "approved" : "rejected"} your ${request.type.toLowerCase()} leave request.`,
    "/leave",
  );

  await logActivity(session, {
    action: "Reviewed leave request",
    entityType: "LEAVE",
    entityId: requestId,
    entityLabel: request.staff.name,
    summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} ${request.staff.name}'s ${request.type.toLowerCase()} leave request`,
  });

  revalidatePath("/leave");
}
