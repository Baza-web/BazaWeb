"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRecordSale, isCompanyWide } from "@/lib/rbac";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { computeExpectedCash } from "@/lib/cashDrawer";
import { round2 } from "@/lib/utils";

const openSchema = z.object({
  branchId: z.string().min(1),
  openingFloat: z.coerce.number().min(0),
});

export async function openCashDrawer(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const branchId = isCompanyWide(session.roles)
    ? String(formData.get("branchId"))
    : session.branchId ?? String(formData.get("branchId"));
  const parsed = openSchema.parse({ branchId, openingFloat: formData.get("openingFloat") });

  const existing = await db.cashDrawerSession.findFirst({ where: { branchId: parsed.branchId, closedAt: null } });
  if (existing) throw new Error("A shift is already open for this branch — close it first.");

  await db.cashDrawerSession.create({
    data: {
      branchId: parsed.branchId,
      openedById: session.staffId,
      openingFloat: round2(parsed.openingFloat),
      businessId: await requireCurrentBusinessId(),
    },
  });
  revalidatePath("/accounting/cash-drawer");
}

const closeSchema = z.object({
  countedCash: z.coerce.number().min(0),
  notes: z.string().optional(),
});

export async function closeCashDrawer(drawerSessionId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canRecordSale(session.roles)) throw new Error("Forbidden");

  const drawer = await db.cashDrawerSession.findFirst({ where: { id: drawerSessionId, closedAt: null } });
  if (!drawer) throw new Error("Forbidden");

  const parsed = closeSchema.parse({
    countedCash: formData.get("countedCash"),
    notes: formData.get("notes") || undefined,
  });

  const closedAt = new Date();
  const expectedCash = await computeExpectedCash(drawer, closedAt);
  const countedCash = round2(parsed.countedCash);
  const variance = round2(countedCash - expectedCash);

  await db.cashDrawerSession.update({
    where: { id: drawerSessionId },
    data: { closedAt, closedById: session.staffId, countedCash, expectedCash, variance, notes: parsed.notes },
  });
  revalidatePath("/accounting/cash-drawer");
}
