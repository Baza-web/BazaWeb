"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { runAssetDepreciation, disposeAssetAndPost } from "@/lib/assets";
import { round2 } from "@/lib/utils";

const assetSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().min(2),
  category: z.string().min(1),
  purchaseDate: z.coerce.date(),
  purchaseCost: z.coerce.number().positive(),
  salvageValue: z.coerce.number().min(0).default(0),
  usefulLifeMonths: z.coerce.number().int().positive(),
  notes: z.string().optional(),
});

export async function createAsset(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const parsed = assetSchema.parse({
    branchId: formData.get("branchId"),
    name: formData.get("name"),
    category: formData.get("category"),
    purchaseDate: formData.get("purchaseDate"),
    purchaseCost: formData.get("purchaseCost"),
    salvageValue: formData.get("salvageValue") || 0,
    usefulLifeMonths: formData.get("usefulLifeMonths"),
    notes: formData.get("notes") || undefined,
  });

  if (parsed.salvageValue >= parsed.purchaseCost) {
    throw new Error("Salvage value must be less than the purchase cost.");
  }

  await db.asset.create({
    data: { ...parsed, createdById: session.staffId, businessId: await requireCurrentBusinessId() },
  });
  revalidatePath("/accounting/assets");
}

export async function runDepreciationForCurrentMonth() {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  await runAssetDepreciation(session, new Date());
  revalidatePath("/accounting/assets");
  revalidatePath("/accounting/trial-balance");
  revalidatePath("/accounting/balance-sheet");
}

const disposeSchema = z.object({
  proceeds: z.coerce.number().min(0).default(0),
});

export async function disposeAsset(assetId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const asset = await db.asset.findUniqueOrThrow({ where: { id: assetId } });
  if (asset.status === "DISPOSED") throw new Error("This asset was already disposed.");

  const parsed = disposeSchema.parse({ proceeds: formData.get("proceeds") || 0 });
  const proceeds = round2(parsed.proceeds);

  await db.$transaction(async (tx) => {
    await disposeAssetAndPost(session, asset, proceeds, tx);
    await tx.asset.update({
      where: { id: assetId },
      data: { status: "DISPOSED", disposedAt: new Date(), disposalProceeds: proceeds },
    });
  });

  revalidatePath("/accounting/assets");
  revalidatePath("/accounting/trial-balance");
  revalidatePath("/accounting/balance-sheet");
}
