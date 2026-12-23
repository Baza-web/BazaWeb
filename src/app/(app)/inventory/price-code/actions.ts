"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManagePriceCode } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { checkCodeWord } from "@/lib/priceCode";
import { toActionError, type ActionResult } from "@/lib/custodyJobs";

const DENIED = "Only the Owner or an Admin can change the price code.";

/**
 * Sets or replaces this business's price code word. Applies at once for
 * Owner and Admin (a business setting, not a record edit, so it does not go
 * through edit requests). The word itself is never written to the activity
 * log — only the fact that it changed.
 */
export async function savePriceCodeWord(formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManagePriceCode(session.roles)) return { error: DENIED };
  try {
    const check = checkCodeWord(String(formData.get("word") ?? ""));
    if (!check.ok) return { error: check.error };
    const business = await db.business.findUnique({ where: { id: session.businessId }, select: { priceCodeWord: true } });
    if (!business) return { error: "Your business could not be found. Sign in again." };
    if (business.priceCodeWord === check.word) return { ok: true, message: "That is already your code word — nothing changed." };
    await db.business.update({ where: { id: session.businessId }, data: { priceCodeWord: check.word } });
    await logActivity(session, {
      action: business.priceCodeWord ? "UPDATE" : "CREATE",
      entityType: "PRICE_CODE",
      entityId: session.businessId,
      entityLabel: "Price code",
      summary: business.priceCodeWord ? "Changed the price code word" : "Set a price code word",
    });
    revalidatePath("/inventory/price-code");
    return {
      ok: true,
      message: business.priceCodeWord
        ? "Code word changed. Coded costs on every item now use the new word — tags written with the old word no longer match."
        : "Code word saved. The coded cost now shows on every item.",
    };
  } catch (e) {
    return toActionError(e);
  }
}

/** Turns the price code off: no coded cost is shown anywhere until a new word is set. */
export async function removePriceCodeWord(): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManagePriceCode(session.roles)) return { error: DENIED };
  try {
    const business = await db.business.findUnique({ where: { id: session.businessId }, select: { priceCodeWord: true } });
    if (!business?.priceCodeWord) return { error: "There is no price code to remove." };
    await db.business.update({ where: { id: session.businessId }, data: { priceCodeWord: null } });
    await logActivity(session, {
      action: "DELETE",
      entityType: "PRICE_CODE",
      entityId: session.businessId,
      entityLabel: "Price code",
      summary: "Removed the price code word",
    });
    revalidatePath("/inventory/price-code");
    return { ok: true, message: "Price code removed. Coded costs are no longer shown." };
  } catch (e) {
    return toActionError(e);
  }
}
