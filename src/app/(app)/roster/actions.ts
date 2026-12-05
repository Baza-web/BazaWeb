"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageRoster, isCompanyWide } from "@/lib/rbac";
import { notifyStaff } from "@/lib/notifications";
import { logActivity } from "@/lib/activityLog";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { isWeekendDate, formatDate } from "@/lib/utils";

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm, e.g. 09:00");

const shiftSchema = z
  .object({
    staffId: z.string().min(1, "Pick a staff member"),
    date: z.coerce.date(),
    startTime: timeSchema,
    endTime: timeSchema,
    note: z.string().optional(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: "End time must be after the start time",
    path: ["endTime"],
  });

/** Staff a manager is allowed to roster — their own branch unless company-wide. Guards against assigning a shift to someone outside the caller's reach, same shape as canManageStaffScoped's branch check elsewhere. */
async function assertCanRosterStaff(session: { roles: import("@prisma/client").Role[]; branchId: string | null }, staffId: string) {
  const staff = await db.staff.findUniqueOrThrow({ where: { id: staffId } });
  if (!isCompanyWide(session.roles) && staff.branchId !== session.branchId) {
    throw new Error("Forbidden");
  }
  if (!staff.branchId) throw new Error(`${staff.name} has no branch assigned — set one on their Staff profile first.`);
  return staff;
}

export async function createShift(formData: FormData): Promise<{ error?: string }> {
  const session = await requireSessionOrRedirect();
  if (!canManageRoster(session.roles)) throw new Error("Forbidden");

  const parsed = shiftSchema.safeParse({
    staffId: formData.get("staffId"),
    date: formData.get("date"),
    startTime: formData.get("startTime"),
    endTime: formData.get("endTime"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid shift." };

  const staff = await assertCanRosterStaff(session, parsed.data.staffId);
  const weekend = isWeekendDate(parsed.data.date);

  const shift = await db.rosterShift.create({
    data: {
      staffId: parsed.data.staffId,
      branchId: staff.branchId!,
      date: parsed.data.date,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      note: parsed.data.note,
      isWeekend: weekend,
      createdById: session.staffId,
      businessId: await requireCurrentBusinessId(),
    },
  });

  await notifyStaff(
    staff.id,
    "ROSTER_SHIFT_ASSIGNED",
    weekend ? "New weekend shift" : "New roster shift",
    `${session.name} rostered you for ${formatDate(parsed.data.date)}, ${parsed.data.startTime}–${parsed.data.endTime}.`,
    "/roster",
  );
  await logActivity(session, {
    action: "Assigned roster shift",
    entityType: "ROSTER",
    entityId: shift.id,
    entityLabel: staff.name,
    summary: `Rostered ${staff.name} for ${formatDate(parsed.data.date)}, ${parsed.data.startTime}–${parsed.data.endTime}`,
  });

  revalidatePath("/roster");
  return {};
}

const updateSchema = z
  .object({
    date: z.coerce.date(),
    startTime: timeSchema,
    endTime: timeSchema,
    note: z.string().optional(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: "End time must be after the start time",
    path: ["endTime"],
  });

export async function updateShift(shiftId: string, formData: FormData): Promise<{ error?: string }> {
  const session = await requireSessionOrRedirect();
  if (!canManageRoster(session.roles)) throw new Error("Forbidden");

  const shift = await db.rosterShift.findUniqueOrThrow({ where: { id: shiftId }, include: { staff: true } });
  if (!isCompanyWide(session.roles) && shift.branchId !== session.branchId) throw new Error("Forbidden");

  const parsed = updateSchema.safeParse({
    date: formData.get("date"),
    startTime: formData.get("startTime"),
    endTime: formData.get("endTime"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid shift." };

  await db.rosterShift.update({
    where: { id: shiftId },
    data: {
      date: parsed.data.date,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      note: parsed.data.note,
      isWeekend: isWeekendDate(parsed.data.date),
    },
  });

  await notifyStaff(
    shift.staffId,
    "ROSTER_SHIFT_ASSIGNED",
    "Roster shift updated",
    `${session.name} changed your shift to ${formatDate(parsed.data.date)}, ${parsed.data.startTime}–${parsed.data.endTime}.`,
    "/roster",
  );
  await logActivity(session, {
    action: "Updated roster shift",
    entityType: "ROSTER",
    entityId: shiftId,
    entityLabel: shift.staff.name,
    summary: `Updated ${shift.staff.name}'s shift to ${formatDate(parsed.data.date)}, ${parsed.data.startTime}–${parsed.data.endTime}`,
  });

  revalidatePath("/roster");
  return {};
}

export async function deleteShift(shiftId: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageRoster(session.roles)) throw new Error("Forbidden");

  const shift = await db.rosterShift.findUniqueOrThrow({ where: { id: shiftId }, include: { staff: true } });
  if (!isCompanyWide(session.roles) && shift.branchId !== session.branchId) throw new Error("Forbidden");

  await db.rosterShift.delete({ where: { id: shiftId } });

  await notifyStaff(
    shift.staffId,
    "ROSTER_SHIFT_ASSIGNED",
    "Roster shift removed",
    `${session.name} removed your shift on ${formatDate(shift.date)}.`,
    "/roster",
  );
  await logActivity(session, {
    action: "Removed roster shift",
    entityType: "ROSTER",
    entityId: shiftId,
    entityLabel: shift.staff.name,
    summary: `Removed ${shift.staff.name}'s shift on ${formatDate(shift.date)}`,
  });

  revalidatePath("/roster");
}

/**
 * Copies every shift from one week onto the following week (same staff, same
 * times, 7 days later) — rosters repeat more than they change, so this is
 * the fast path for "same as last week" instead of re-entering every cell.
 * Skips any (staff, date) that already has a shift in the target week so
 * re-running it is harmless.
 */
export async function copyWeekForward(weekStart: string, _formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageRoster(session.roles)) throw new Error("Forbidden");

  const start = new Date(weekStart);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);

  const sourceShifts = await db.rosterShift.findMany({
    where: {
      date: { gte: start, lt: end },
      ...(isCompanyWide(session.roles) ? {} : { branchId: session.branchId ?? "__none__" }),
    },
  });

  const businessId = await requireCurrentBusinessId();
  let copied = 0;
  for (const shift of sourceShifts) {
    const targetDate = new Date(shift.date);
    targetDate.setUTCDate(targetDate.getUTCDate() + 7);

    const exists = await db.rosterShift.findFirst({ where: { staffId: shift.staffId, date: targetDate } });
    if (exists) continue;

    await db.rosterShift.create({
      data: {
        staffId: shift.staffId,
        branchId: shift.branchId,
        date: targetDate,
        startTime: shift.startTime,
        endTime: shift.endTime,
        note: shift.note,
        isWeekend: isWeekendDate(targetDate),
        createdById: session.staffId,
        businessId,
      },
    });
    copied++;
    await notifyStaff(
      shift.staffId,
      "ROSTER_SHIFT_ASSIGNED",
      isWeekendDate(targetDate) ? "New weekend shift" : "New roster shift",
      `${session.name} rostered you for ${formatDate(targetDate)}, ${shift.startTime}–${shift.endTime}.`,
      "/roster",
    );
  }

  await logActivity(session, {
    action: "Copied roster week forward",
    entityType: "ROSTER",
    entityLabel: "Roster",
    summary: `Copied ${copied} shift(s) from the week of ${formatDate(start)} to the following week`,
  });

  revalidatePath("/roster");
}
