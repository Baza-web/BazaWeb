"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { canCreateOrders } from "@/lib/rbac";
import { changeOrderStatus, addOrderComment } from "../orders/actions";
import { readUploadedFile, saveUploadedFile } from "@/lib/uploads";
import { sendWhatsAppImage } from "@/lib/whatsapp";
import { generateNecklaceMockup, imageGenConfigured } from "@/lib/ai";

type DesignExtractedJson = { customerName: string | null; engravingText: string | null; metal: string | null; styleNotes: string | null };

const MOCKUP_MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/**
 * Applies (or rejects) a Phase 0 WhatsApp order-update suggestion (see
 * WhatsAppOrderKind in prisma/schema.prisma). Deliberately reuses
 * changeOrderStatus/addOrderComment from orders/actions.ts rather than
 * writing a new mutation path — whoever approves this goes through the
 * exact same RBAC (assigned-or-manager, branch match, restricted-status
 * gate) as a manual edit on the order itself would, so a staff member
 * who can SEE this card but isn't allowed to touch that particular order
 * still gets rejected here, visibly, not silently applied.
 */
export async function approveWhatsAppOrderUpdate(whatsappOrderId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();

  const suggestion = await db.whatsAppInboundOrder.findUniqueOrThrow({ where: { id: whatsappOrderId } });
  if (suggestion.kind !== "ORDER_UPDATE" || suggestion.status !== "PENDING") {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("That suggestion has already been handled."));
  }

  const targetOrderId = String(formData.get("targetOrderId") ?? "").trim() || suggestion.targetOrderId;
  const status = String(formData.get("status") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!targetOrderId) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("Pick which order this update applies to first."));
  }
  if (!status && !note) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("Choose a status or add a note before applying."));
  }

  let applyError: string | null = null;
  try {
    if (status) {
      const statusForm = new FormData();
      statusForm.set("status", status);
      statusForm.set("reason", note || "Via WhatsApp");
      await changeOrderStatus(targetOrderId, statusForm);
    } else {
      const commentForm = new FormData();
      commentForm.set("body", note);
      await addOrderComment(targetOrderId, commentForm);
    }
  } catch (err) {
    applyError = err instanceof Error ? err.message : "Couldn't apply that update.";
  }

  if (applyError) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent(applyError));
  }

  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: { status: "CONVERTED", targetOrderId, reviewedById: session.staffId, reviewedAt: new Date() },
  });

  revalidatePath("/whatsapp-orders");
  revalidatePath(`/orders/${targetOrderId}`);
  redirect("/whatsapp-orders?success=" + encodeURIComponent("Order updated."));
}

export async function dismissWhatsAppOrderUpdate(whatsappOrderId: string) {
  const session = await requireSessionOrRedirect();
  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: { status: "DISMISSED", reviewedById: session.staffId, reviewedAt: new Date() },
  });
  revalidatePath("/whatsapp-orders");
}

/**
 * The ONLY place in this codebase that sends anything to a customer over
 * WhatsApp (see sendWhatsAppImage in src/lib/whatsapp.ts and the
 * WhatsAppOrderKind.DESIGN_REQUEST doc comment in prisma/schema.prisma) —
 * gated behind canCreateOrders, same role check as the "Custom order" action
 * already visible on this page, since a design request is a bespoke-order
 * precursor. Requires a staff member to have already looked at the mockup;
 * never called automatically from the webhook.
 */
export async function sendDesignMockup(whatsappOrderId: string) {
  const session = await requireSessionOrRedirect();
  if (!canCreateOrders(session.roles)) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("You don't have access to send design mockups."));
  }

  const request = await db.whatsAppInboundOrder.findUniqueOrThrow({ where: { id: whatsappOrderId } });
  if (request.kind !== "DESIGN_REQUEST" || request.status !== "PENDING") {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("That design request has already been handled."));
  }
  if (!request.mockupImagePath) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("No mockup image to send yet — regenerate it first."));
  }

  const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId } });
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!business.whatsappPhoneNumberId || !accessToken) {
    redirect(
      "/whatsapp-orders?error=" +
        encodeURIComponent("WhatsApp sending isn't configured yet — check Settings and the server's WHATSAPP_ACCESS_TOKEN."),
    );
  }

  const buffer = await readUploadedFile(request.mockupImagePath);
  if (!buffer) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("Couldn't read the mockup image — try regenerating it."));
  }

  const ext = request.mockupImagePath.slice(request.mockupImagePath.lastIndexOf("."));
  const mimeType = MOCKUP_MIME_BY_EXT[ext] ?? "image/jpeg";

  const result = await sendWhatsAppImage({
    phoneNumberId: business.whatsappPhoneNumberId,
    accessToken,
    toPhone: request.fromPhone,
    imageBuffer: buffer,
    mimeType,
    caption: "Here's a mockup of your custom design \u2014 let us know what you think!",
  });

  if (!result.ok) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent(result.error));
  }

  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: {
      status: "CONVERTED",
      mockupSentAt: new Date(),
      mockupSentById: session.staffId,
      reviewedById: session.staffId,
      reviewedAt: new Date(),
    },
  });

  revalidatePath("/whatsapp-orders");
  redirect("/whatsapp-orders?success=" + encodeURIComponent("Mockup sent to the customer."));
}

/** Re-rolls the AI mockup for a still-pending design request, optionally with extra instructions a staff member typed in — never touches mockupSentAt/mockupSentById. */
export async function regenerateDesignMockup(whatsappOrderId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canCreateOrders(session.roles)) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("You don't have access to regenerate design mockups."));
  }

  const request = await db.whatsAppInboundOrder.findUniqueOrThrow({ where: { id: whatsappOrderId } });
  if (request.kind !== "DESIGN_REQUEST" || request.status !== "PENDING") {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("That design request has already been handled."));
  }
  if (!imageGenConfigured()) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("Mockup generation isn't configured yet \u2014 set GOOGLE_AI_API_KEY on the server."));
  }

  const extra = String(formData.get("extraInstructions") ?? "").trim();
  const extracted = request.extractedJson as unknown as DesignExtractedJson;
  const styleNotes = [extracted.styleNotes, extra].filter(Boolean).join(" \u2014 ") || null;

  const mockup = await generateNecklaceMockup({
    customerName: extracted.customerName,
    engravingText: extracted.engravingText,
    metal: extracted.metal,
    styleNotes,
  });
  if (!mockup) {
    redirect("/whatsapp-orders?error=" + encodeURIComponent("Couldn't generate a mockup \u2014 try again in a moment."));
  }

  const mockupFile = new File([new Uint8Array(mockup.buffer)], "mockup.png", { type: mockup.mimeType });
  const mockupImagePath = await saveUploadedFile(mockupFile, "whatsapp-mockups");

  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: {
      mockupImagePath,
      mockupPrompt: [extracted.customerName, extracted.engravingText, extracted.metal, styleNotes].filter(Boolean).join(" \u00b7 "),
    },
  });

  revalidatePath("/whatsapp-orders");
  redirect("/whatsapp-orders?success=" + encodeURIComponent("Mockup regenerated \u2014 check it before sending."));
}

export async function dismissDesignRequest(whatsappOrderId: string) {
  const session = await requireSessionOrRedirect();
  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: { status: "DISMISSED", reviewedById: session.staffId, reviewedAt: new Date() },
  });
  revalidatePath("/whatsapp-orders");
}
