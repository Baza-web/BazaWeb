"use server";

import { isCurrencyCode } from "@/lib/currency";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { firstBusinessId, requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { BusinessHasDataError, BusinessSlugTakenError, deleteBusinessPermanently, provisionBusiness } from "@/lib/provisioning";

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
  const subdomainEnabled = formData.get("subdomainEnabled") === "on";
  const simpleMenu = formData.get("kind") === "TRADER";
  const currency = formData.get("currency");
  if (!isCurrencyCode(currency)) redirect("/platform-admin?error=" + encodeURIComponent("Choose the currency of their accounts."));

  if (!businessName || !ownerEmail || !ownerPassword) {
    redirect("/platform-admin?error=" + encodeURIComponent("Business name, owner email, and a password are all required."));
  }

  let result;
  try {
    result = await provisionBusiness({ businessName, ownerEmail, ownerPassword, ownerName, branchName, subdomainEnabled, simpleMenu, currency });
  } catch (err) {
    const message = err instanceof BusinessSlugTakenError ? err.message : (err as Error).message;
    redirect("/platform-admin?error=" + encodeURIComponent(message));
  }

  revalidatePath("/platform-admin");
  redirect(
    "/platform-admin?message=" +
      encodeURIComponent(
        `"${result.business.name}" created. Give ${result.owner.email} the password you just set — they can sign in right away.`,
      ),
  );
}

/**
 * Sets a business's name/plan/status, and optionally grants it lifetime
 * free access on whatever plan tier is selected (Starter/Growth/Pro — any
 * of them, not just a single "free tier"). This is the ONLY place
 * `grantedFree` is ever written, and it's reachable only after
 * requirePlatformSuperadmin() above — no business's own Owner, and no
 * unauthenticated caller, can grant this to themselves or anyone else.
 * Business is the one model the tenant-scoping Prisma extension never
 * auto-scopes (see src/lib/db.ts), so this plain db.business.update()
 * already reaches any business regardless of which one this session is
 * currently logged into — no separate cross-tenant client needed. Renaming
 * never touches the slug — subdomain links and certificates already issued
 * for it stay valid.
 */
export async function updateBusinessSubscription(businessId: string, formData: FormData) {
  const session = await requirePlatformSuperadmin();

  const name = String(formData.get("name") ?? "").trim();
  const plan = planSchema.parse(formData.get("plan"));
  const subscriptionStatus = statusSchema.parse(formData.get("subscriptionStatus"));
  const grantedFree = formData.get("grantedFree") === "on";
  const subdomainEnabled = formData.get("subdomainEnabled") === "on";
  const tradeApproved = formData.get("tradeApproved") === "on";

  if (!name) {
    redirect("/platform-admin?error=" + encodeURIComponent("Business name can't be empty."));
  }

  // Keep the original approval date and approver when nothing changed.
  const current = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { tradeApprovedAt: true } });
  const tradeApproval =
    tradeApproved === Boolean(current.tradeApprovedAt)
      ? {}
      : { tradeApprovedAt: tradeApproved ? new Date() : null, tradeApprovedByEmail: tradeApproved ? session.email : null };

  await db.business.update({
    where: { id: businessId },
    data: {
      ...tradeApproval,
      name,
      plan,
      subscriptionStatus,
      grantedFree,
      grantedByEmail: grantedFree ? session.email : null,
      grantedAt: grantedFree ? new Date() : null,
      subdomainEnabled,
    },
  });

  revalidatePath("/platform-admin");
}

/**
 * Permanently deletes a business — only reachable after typing its exact
 * slug as confirmation, and only actually succeeds if the business is empty
 * (see deleteBusinessPermanently's own doc comment for why that's enforced
 * by the database rather than hand-rolled here).
 */
export async function deleteBusiness(businessId: string, formData: FormData) {
  await requirePlatformSuperadmin();

  const business = await db.business.findUnique({ where: { id: businessId } });
  if (!business) {
    redirect("/platform-admin?error=" + encodeURIComponent("That business no longer exists."));
  }

  // Platform admins are recognised by their account in it (see platformAdmin.ts).
  if (business.id === (await firstBusinessId())) {
    redirect("/platform-admin?error=" + encodeURIComponent(`"${business.name}" is the platform's own first business and can't be deleted.`));
  }

  const confirmSlug = String(formData.get("confirmSlug") ?? "").trim();
  if (confirmSlug !== business.slug) {
    redirect(
      "/platform-admin?error=" +
        encodeURIComponent(`Typed confirmation didn't match — type "${business.slug}" exactly to delete "${business.name}".`),
    );
  }

  try {
    await deleteBusinessPermanently(businessId);
  } catch (err) {
    const message = err instanceof BusinessHasDataError ? err.message : (err as Error).message;
    redirect("/platform-admin?error=" + encodeURIComponent(message));
  }

  revalidatePath("/platform-admin");
  redirect("/platform-admin?message=" + encodeURIComponent(`"${business.name}" was permanently deleted.`));
}
