"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { BusinessSlugTakenError, provisionBusiness } from "@/lib/provisioning";

const planSchema = z.enum(["FREE", "BASIC", "PRO"]);
const statusSchema = z.enum(["ACTIVE", "CANCELED"]);

/** Creates a new tenant by hand from the UI — the same provisioning logic /api/provision-business uses. */
export async function createTenant(formData: FormData) {
  await requirePlatformSuperadmin();

  const businessName = String(formData.get("businessName") ?? "").trim();
  const ownerEmail = String(formData.get("ownerEmail") ?? "").trim();
  const ownerPassword = String(formData.get("ownerPassword") ?? "");
  const ownerName = String(formData.get("ownerName") ?? "").trim() || undefined;
  const branchName = String(formData.get("branchName") ?? "").trim() || undefined;

  if (!businessName || !ownerEmail || !ownerPassword) {
    redirect("/platform-admin?error=" + encodeURIComponent("Business name, owner email, and a password are all required."));
  }

  let result;
  try {
    result = await provisionBusiness({ businessName, ownerEmail, ownerPassword, ownerName, branchName });
  } catch (err) {
    const message = err instanceof BusinessSlugTakenError ? err.message : (err as Error).message;
    redirect("/platform-admin?error=" + encodeURIComponent(message));
  }

  revalidatePath("/platform-admin");
  redirect(
    "/platform-admin?created=" +
      encodeURIComponent(
        `"${result.business.name}" created. Give ${result.owner.email} the password you just set — they can sign in right away.`,
      ),
  );
}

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
