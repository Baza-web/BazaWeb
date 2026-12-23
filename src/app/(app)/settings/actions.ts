"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { disconnectDrive } from "@/lib/googleDrive";
import { disconnectMail } from "@/lib/googleMail";
import { connectGemLab, disconnectGemLab, testGemLabConnection } from "@/lib/gemlab";
import { db } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { Prisma } from "@prisma/client";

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

const PHONE_DIGITS_ONLY = /^\d{8,15}$/;

/**
 * Public storefront (Phase 1 — src/app/shop/, read-only catalog). The
 * number is kept as digits only (no "+", spaces or leading zero) because
 * that's exactly the format a wa.me link needs — see buildWhatsAppLink in
 * src/app/shop/page.tsx.
 */
export async function updateStorefrontSettings(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const enabled = formData.get("storefrontEnabled") === "on";
  const rawNumber = String(formData.get("whatsappContactNumber") ?? "").replace(/[^\d]/g, "");

  if (rawNumber && !PHONE_DIGITS_ONLY.test(rawNumber)) {
    redirect("/settings?error=" + encodeURIComponent("That WhatsApp number doesn't look right — digits only, country code first (e.g. 94771234567)."));
  }

  await db.business.update({
    where: { id: session.businessId },
    data: { storefrontEnabled: enabled, whatsappContactNumber: rawNumber || null },
  });

  revalidatePath("/settings");
  redirect("/settings?success=" + encodeURIComponent("Storefront settings saved."));
}

/**
 * The id Meta assigns to THIS business's own WhatsApp Business phone number
 * (found in the Meta dashboard once the number is registered under the
 * platform's shared WhatsApp App — not a phone number itself, so no digits-
 * only format check). The inbound webhook (src/app/api/whatsapp/webhook/route.ts)
 * uses this to know which business a message belongs to; see
 * Business.whatsappPhoneNumberId in prisma/schema.prisma for why.
 */
export async function updateWhatsAppInboundSettings(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const raw = String(formData.get("whatsappPhoneNumberId") ?? "").trim();

  try {
    await db.business.update({
      where: { id: session.businessId },
      data: { whatsappPhoneNumberId: raw || null },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      redirect(
        "/settings?error=" +
          encodeURIComponent("That phone number id is already connected to another business — check the Meta dashboard."),
      );
    }
    throw err;
  }

  revalidatePath("/settings");
  redirect("/settings?success=" + encodeURIComponent("WhatsApp inbound settings saved."));
}

export async function saveGemLabApiKey(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const apiKey = String(formData.get("apiKey") ?? "").trim();
  if (!apiKey) {
    redirect("/settings?error=" + encodeURIComponent("Paste the API key GemLab gave you when you issued it."));
  }

  await connectGemLab(apiKey, session.staffId);
  revalidatePath("/settings");
  redirect("/settings?success=" + encodeURIComponent("GemLab API key saved."));
}

export async function disconnectGemLabIntegration() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await disconnectGemLab();
  revalidatePath("/settings");
}

export async function checkGemLabConnection() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const result = await testGemLabConnection();
  redirect(
    result.ok
      ? "/settings?success=" + encodeURIComponent(`Connected — GemLab resolved laboratory ${result.laboratoryId}.`)
      : "/settings?error=" + encodeURIComponent(result.error),
  );
}
