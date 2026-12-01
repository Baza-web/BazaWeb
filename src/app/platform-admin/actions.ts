"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";

const planSchema = z.enum(["FREE", "BASIC", "PRO"]);
const statusSchema = z.enum(["ACTIVE", "CANCELED"]);

/**
 * Sets a business's plan/status, and optionally marks it as comped by the
 * platform operator (free regardless of which plan is listed). Business is
 * the one model the tenant-scoping Prisma extension never auto-scopes (see
 * src/lib/db.ts), so this plain db.business.update() already reaches any
 * business regardless of which one this session is currently logged into —
 * no separate cross-tenant client needed.
 */
export async function updateBusinessSubscription(businessId: string, formData: FormData) {
  const session = await requirePlatformSuperadmin();

  const plan = planSchema.parse(formData.get("plan"));
  const subscriptionStatus = statusSchema.parse(formData.get("subscriptionStatus"));
  const grantedFree = formData.get("grantedFree") === "on";

  await db.business.update({
    where: { id: businessId },
    data: {
      plan,
      subscriptionStatus,
      grantedFree,
      grantedByEmail: grantedFree ? session.email : null,
      grantedAt: grantedFree ? new Date() : null,
    },
  });

  revalidatePath("/platform-admin");
}
