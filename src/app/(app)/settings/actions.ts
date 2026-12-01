"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { disconnectDrive } from "@/lib/googleDrive";
import { disconnectMail } from "@/lib/googleMail";
import { db } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";

export async function disconnectGoogleDrive() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await disconnectDrive();
  revalidatePath("/settings");
}

export async function disconnectGmail() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await disconnectMail();
  revalidatePath("/settings");
}

/**
 * Lets this business's own Owner upload their logo — shown in their own
 * AppShell sidebar and on their branded subdomain login page in place of
 * the platform's generic GEMFLOW mark (see src/components/GemflowLogo.tsx).
 * Business is the one model the tenant-scoping extension never auto-scopes
 * (see src/lib/db.ts), so the explicit `id: session.businessId` here — a
 * trusted value from the signed session, never user input — is what keeps
 * this scoped to the caller's own business; nothing here lets an Owner set
 * another business's logo.
 */
export async function updateBusinessLogo(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    revalidatePath("/settings");
    return;
  }

  const logoUrl = await saveUploadedFile(file, "logos");
  if (!logoUrl) {
    redirect("/settings?error=" + encodeURIComponent("That file doesn't look like a real image (jpg/png/gif/webp)."));
  }

  await db.business.update({ where: { id: session.businessId }, data: { logoUrl } });
  revalidatePath("/settings");
  revalidatePath("/", "layout");
  redirect("/settings?success=" + encodeURIComponent("Logo updated."));
}

export async function removeBusinessLogo() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await db.business.update({ where: { id: session.businessId }, data: { logoUrl: null } });
  revalidatePath("/settings");
  revalidatePath("/", "layout");
}
