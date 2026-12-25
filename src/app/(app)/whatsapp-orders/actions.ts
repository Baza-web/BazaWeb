"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePlanFeature } from "@/lib/planLimits";
import { changeOrderStatus, addOrderComment } from "../orders/actions";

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
  await requirePlanFeature("whatsapp");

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
  await requirePlanFeature("whatsapp");
  await db.whatsAppInboundOrder.update({
    where: { id: whatsappOrderId },
    data: { status: "DISMISSED", reviewedById: session.staffId, reviewedAt: new Date() },
  });
  revalidatePath("/whatsapp-orders");
}
