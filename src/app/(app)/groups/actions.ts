"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect, type SessionPayload } from "@/lib/auth";
import { canManageGroups, isCompanyWide } from "@/lib/rbac";
import { requireCurrentBusinessId } from "@/lib/tenantContext";

export async function createGroup(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageGroups(session.roles)) throw new Error("Forbidden");

  const branchId = isCompanyWide(session.roles)
    ? String(formData.get("branchId"))
    : session.branchId ?? String(formData.get("branchId"));

  const { name } = z.object({ name: z.string().min(2) }).parse({ name: formData.get("name") });
  const isCreativeTeam = formData.get("isCreativeTeam") === "on";

  await db.staffGroup.create({ data: { name, branchId, isCreativeTeam, businessId: await requireCurrentBusinessId() } });
  revalidatePath("/groups");
  revalidatePath("/creative");
}

async function assertGroupInScope(groupId: string, session: SessionPayload) {
  const group = await db.staffGroup.findUniqueOrThrow({ where: { id: groupId } });
  if (!isCompanyWide(session.roles) && group.branchId !== session.branchId) {
    throw new Error("Forbidden");
  }
  return group;
}

export async function addGroupMember(groupId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageGroups(session.roles)) throw new Error("Forbidden");

  const group = await assertGroupInScope(groupId, session);
  const staffId = String(formData.get("staffId"));
  if (!staffId) return;

  const staff = await db.staff.findUniqueOrThrow({ where: { id: staffId } });
  if (!isCompanyWide(session.roles) && staff.branchId !== group.branchId) {
    throw new Error("Staff must belong to the group's branch.");
  }

  await db.staffGroup.update({
    where: { id: groupId },
    data: { members: { connect: { id: staffId } } },
  });
  revalidatePath("/groups");
  revalidatePath("/creative");
}

export async function removeGroupMember(groupId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageGroups(session.roles)) throw new Error("Forbidden");

  await assertGroupInScope(groupId, session);
  const staffId = String(formData.get("staffId"));

  await db.staffGroup.update({
    where: { id: groupId },
    data: { members: { disconnect: { id: staffId } } },
  });
  revalidatePath("/groups");
  revalidatePath("/creative");
}
