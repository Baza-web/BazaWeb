"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { requireCurrentBusinessId } from "@/lib/tenantContext";

const taxRateSchema = z.object({
  name: z.string().min(2).max(50),
  rate: z.coerce.number().min(0).max(100),
  accountId: z.string().min(1),
});

export async function createTaxRate(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const parsed = taxRateSchema.parse({
    name: formData.get("name"),
    rate: formData.get("rate"),
    accountId: formData.get("accountId"),
  });

  const account = await db.account.findFirst({ where: { id: parsed.accountId, type: "LIABILITY" } });
  if (!account) throw new Error("Pick a liability account for this tax to post to.");

  const existing = await db.taxRate.findFirst({ where: { name: parsed.name } });
  if (existing) throw new Error(`A tax rate named "${parsed.name}" already exists.`);

  await db.taxRate.create({ data: { ...parsed, businessId: await requireCurrentBusinessId() } });
  revalidatePath("/accounting/tax-rates");
}

export async function toggleTaxRateEnabled(taxRateId: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const rate = await db.taxRate.findUniqueOrThrow({ where: { id: taxRateId } });
  await db.taxRate.update({ where: { id: taxRateId }, data: { enabled: !rate.enabled } });
  revalidatePath("/accounting/tax-rates");
  revalidatePath("/sales/new");
}
