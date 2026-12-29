"use server";

import { revalidatePath } from "next/cache";
import { unscopedDb } from "@/lib/db";
import { EXTRA_STONES } from "@/lib/listingHelpRules";
import { SELLER_CHECKS, isCheckedSeller } from "@/lib/marketTrustRules";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { PLAN_DETAILS, isPaidPlan } from "@/lib/stripe";
import { canOpen } from "@/lib/tools";
import { addToClients, tellOwners } from "@/lib/upgrade";

const PAGE = "/platform-admin/shops";

const tellShopOwners = (businessId: string, title: string, body: string, link = "/my-shop") => tellOwners(businessId, title, body, link);

/** Lets buyers see a shop, or takes it away from them. Nothing in it changes; its owner gets a notice. */
export async function decideShop(businessId: string, decision: "APPROVED" | "HIDDEN", formData: FormData): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  if (decision !== "APPROVED" && decision !== "HIDDEN") return { error: "Choose yes or no." };
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (decision === "HIDDEN" && note.length < 5) return { error: "Write what is missing or wrong, so the shop can put it right." };

  if (decision === "APPROVED") {
    const shop = await unscopedDb.business.findUnique({ where: { id: businessId, practiceFilledAt: null }, select: { marketStatus: true, sellerDetailsAt: true } });
    // Shops approved before we asked for these details keep their place, also after they were held back.
    if (shop?.marketStatus === "WAITING" && !shop.sellerDetailsAt) return { error: "This shop hasn't sent its business details yet. Write to them, and ask them to send the details on their My shop page." };
  }

  const { count } = await unscopedDb.business.updateMany({
    where: { id: businessId, practiceFilledAt: null },
    data: { marketStatus: decision, marketNote: decision === "HIDDEN" ? note : null, marketDecidedAt: new Date(), marketDecidedByEmail: session.email },
  });
  if (count === 0) return { error: "That shop is no longer here." };

  const [title, body] = decision === "APPROVED" ? ["Your shop is approved", "Buyers can see it on the marketplace now."] : ["Buyers can't see your shop at the moment", note];
  const { tools } = await unscopedDb.business.findUniqueOrThrow({ where: { id: businessId }, select: { tools: true } });
  await tellShopOwners(businessId, title, body, canOpen(tools, "/inventory/marketplace") ? "/inventory/marketplace" : "/my-shop");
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

/** The $9 have arrived: the stones are added. `askedAt` is the order that was on the page, so two taps add them once. */
export async function addStones(businessId: string, askedAt: string): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  const { count } = await unscopedDb.business.updateMany({
    where: { id: businessId, helpAskedAt: new Date(askedAt), practiceFilledAt: null },
    data: { helpExtra: { increment: EXTRA_STONES.stones }, helpAskedAt: null },
  });
  if (count === 0) return { error: "That order is closed already. Load this page again." };
  await tellHelpOwners(businessId, `${EXTRA_STONES.stones} stones are added`, "The listing helper is ready: photos, names, texts and posts.");
  revalidatePath(PAGE);
  return {};
}

export async function closeStoneOrder(businessId: string, formData: FormData): Promise<{ error?: string }> {
  await requirePlatformSuperadmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (note.length < 5) return { error: "Write why, so the shop understands." };
  const { count } = await unscopedDb.business.updateMany({ where: { id: businessId, helpAskedAt: { not: null } }, data: { helpAskedAt: null } });
  if (count === 0) return { error: "That order is closed already." };
  await tellHelpOwners(businessId, "We closed your order for the listing helper", note);
  revalidatePath(PAGE);
  return {};
}

async function tellHelpOwners(businessId: string, title: string, body: string) {
  const { tools } = await unscopedDb.business.findUniqueOrThrow({ where: { id: businessId }, select: { tools: true } });
  await tellShopOwners(businessId, title, body, canOpen(tools, "/inventory/marketplace") ? "/inventory/marketplace" : "/my-shop");
}

/**
 * A report from a lab outside GemLab OS. "Found" is only for a number that was
 * really looked up on that lab's own website, for a stone of this weight:
 * buyers read "Verified by" with the lab's name. `seen` is what was on the page.
 */
export async function decideLabReport(reportId: string, seen: { labName: string; reportNumber: string; caratWeight: number | null }, decision: "FOUND" | "NOT_FOUND", formData: FormData): Promise<{ error?: string }> {
  const session = await requirePlatformSuperadmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);
  if (decision !== "FOUND" && note.length < 5) return { error: "Write what is wrong, so the shop can put it right." };
  if (decision === "FOUND" && formData.get("looked") !== "on") return { error: "Tick that you have looked it up on the lab's own website." };
  const report = await unscopedDb.stoneReport.findUnique({ where: { id: String(reportId) }, select: { businessId: true, labName: true, reportNumber: true, inventoryItem: { select: { id: true, name: true, caratWeight: true } }, business: { select: { tools: true } } } });
  const same = report && report.labName === seen.labName && report.reportNumber === seen.reportNumber && report.inventoryItem.caratWeight === seen.caratWeight;
  if (!same) return { error: "The shop has just changed this report. Load the page again." };
  if (decision === "FOUND" && report.inventoryItem.caratWeight === null) return { error: "The piece has no weight, so nobody can say that the report is about it. Tell the shop to write it." };
  await unscopedDb.stoneReport.updateMany({
    where: { id: String(reportId), labName: seen.labName, reportNumber: seen.reportNumber },
    data: decision === "FOUND" ? { checkedAt: new Date(), checkedByEmail: session.email, checkedCarats: report.inventoryItem.caratWeight, refusedNote: null } : { checkedAt: null, checkedByEmail: session.email, checkedCarats: null, refusedNote: note },
  });
  const page = canOpen(report.business.tools, "/inventory") ? `/inventory/${report.inventoryItem.id}` : `/my-shop/${report.inventoryItem.id}`;
  await tellShopOwners(report.businessId, decision === "FOUND" ? `Verified by ${report.labName}` : `Your ${report.labName} report isn't shown`, decision === "FOUND" ? `We found report ${report.reportNumber} at the lab. Buyers see it on ${report.inventoryItem.name}.` : `${report.inventoryItem.name}: ${note}`, page);
  revalidatePath(PAGE);
  return {};
}
