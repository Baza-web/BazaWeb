"use server";

import { revalidatePath } from "next/cache";
import { unscopedDb } from "@/lib/db";
import { SELLER_CHECKS, isCheckedSeller } from "@/lib/marketTrustRules";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { PLAN_DETAILS, isPaidPlan } from "@/lib/stripe";
import { addToClients, tellOwners } from "@/lib/upgrade";

const PAGE = "/platform-admin/shops";

const tellShopOwners = (businessId: string, title: string, body: string, link = "/my-shop") => tellOwners(businessId, title, body, link);

/** Lets buyers see a shop, or takes it away from them. Nothing in it changes; its owner gets a notice. */
export async function decideShop(businessId: string, decision: "APPROVED" | "HIDDEN", formData: FormData): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  if (decision !== "APPROVED" && decision !== "HIDDEN") return { error: "Choose yes or no." };
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (decision === "HIDDEN" && note.length < 5) return { error: "Write what is missing or wrong, so the shop can put it right." };

  const { count } = await unscopedDb.business.updateMany({
    where: { id: businessId, practiceFilledAt: null },
    data: { marketStatus: decision, marketNote: decision === "HIDDEN" ? note : null, marketDecidedAt: new Date(), marketDecidedByEmail: session.email },
  });
  if (count === 0) return { error: "That shop is no longer here." };

  const [title, body] = decision === "APPROVED" ? ["Your shop is approved", "Buyers can see it on the marketplace now."] : ["Buyers can't see your shop at the moment", note];
  await tellShopOwners(businessId, title, body);
  revalidatePath(PAGE);
  return {};
}

/** What we have seen of this seller. Buyers read it word for word, so only what was really done. `number` is the one that was on the page. */
export async function saveSellerChecks(businessId: string, number: string | null, formData: FormData): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  const checks = SELLER_CHECKS.map((c) => c.key).filter((key) => formData.get(key) === "on");
  const shop = await unscopedDb.business.findUnique({ where: { id: businessId, practiceFilledAt: null }, select: { marketChecks: true, whatsappContactNumber: true } });
  if (!shop) return { error: "That shop is no longer here." };
  if (shop.whatsappContactNumber !== number) return { error: "The shop has just changed its WhatsApp number. Load this page again." };
  if (checks.includes("CONTACT") && !number) return { error: "This shop has no WhatsApp number, so nobody can have spoken with it there." };
  const { count } = await unscopedDb.business.updateMany({
    where: { id: businessId, whatsappContactNumber: number },
    data: { marketChecks: checks, marketCheckedAt: checks.length > 0 ? new Date() : null, marketCheckedByEmail: checks.length > 0 ? session.email : null },
  });
  if (count === 0) return { error: "The shop has just changed its WhatsApp number. Load this page again." };
  if (isCheckedSeller(checks) && !isCheckedSeller(shop.marketChecks)) await tellShopOwners(businessId, "You are a checked seller now", "Buyers see it on your shop and on every piece.");
  revalidatePath(PAGE);
  return {};
}

/** Takes one piece off the marketplace and the trade room, and closes what was reported about it. The shop reads why. */
export async function takeOff(itemId: string, formData: FormData): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (note.length < 5) return { error: "Write what is wrong, so the shop can put it right." };
  const item = await unscopedDb.inventoryItem.findUnique({ where: { id: itemId }, select: { businessId: true, name: true } });
  if (!item) return { error: "That piece is no longer here." };
  await unscopedDb.$transaction([
    unscopedDb.inventoryItem.update({ where: { id: itemId }, data: { marketBlockedNote: note } }),
    unscopedDb.marketReport.updateMany({ where: { itemId, closedAt: null }, data: { closedAt: new Date(), closedByEmail: session.email } }),
  ]);
  await tellShopOwners(item.businessId, "We took a piece off the marketplace", `${item.name}: ${note}`);
  revalidatePath(PAGE);
  return {};
}

export async function putBack(itemId: string): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  const item = await unscopedDb.inventoryItem.findUnique({ where: { id: itemId }, select: { businessId: true, name: true, marketBlockedNote: true } });
  if (!item) return { error: "That piece is no longer here." };
  if (item.marketBlockedNote !== null) {
    await unscopedDb.inventoryItem.update({ where: { id: itemId }, data: { marketBlockedNote: null } });
    await tellShopOwners(item.businessId, "Your piece can be sold again", `${item.name} is back on the marketplace, unless you have hidden it.`);
  }
  revalidatePath(PAGE);
  return {};
}

export async function closeReport(id: string): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  await unscopedDb.marketReport.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date(), closedByEmail: session.email } });
  revalidatePath(PAGE);
  return {};
}

/** Hides a review from everybody, or shows it again. */
export async function hideReview(id: string, hide: boolean): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  await unscopedDb.marketReview.updateMany({ where: { id }, data: hide === true ? { hiddenAt: new Date(), hiddenByEmail: session.email } : { hiddenAt: null, hiddenByEmail: null } });
  revalidatePath(PAGE);
  return {};
}

/** The money has arrived: the shop gets the whole system on the plan it ordered. `plan` is the one that was on the page, so a changed order is never switched on by mistake. */
export async function switchPlanOn(businessId: string, plan: string): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  if (!isPaidPlan(plan)) return { error: "That isn't a plan somebody can order." };
  const { count } = await unscopedDb.business.updateMany({
    where: { id: businessId, askedPlan: plan, tools: { equals: ["shop"] }, practiceFilledAt: null },
    data: { tools: [], plan, subscriptionStatus: "ACTIVE", simpleMenu: true, askedPlan: null, askedPlanAt: null },
  });
  if (count === 0) return { error: "The shop changed its order, or has a plan already. Load this page again." };
  await addToClients(businessId);
  await tellShopOwners(businessId, `${PLAN_DETAILS[plan].label} is on`, "You have the full system now. Everything from your shop is in it.", "/dashboard");
  revalidatePath(PAGE);
  return {};
}

/** Closes an order without switching anything on. The shop is told and can order again. */
export async function closeOrder(businessId: string, formData: FormData): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (note.length < 5) return { error: "Write why, so the shop understands." };
  const { count } = await unscopedDb.business.updateMany({ where: { id: businessId, askedPlan: { not: null } }, data: { askedPlan: null, askedPlanAt: null } });
  if (count === 0) return { error: "That order is closed already." };
  await tellShopOwners(businessId, "We closed your order for the full system", note, "/settings/plan");
  revalidatePath(PAGE);
  return {};
}
