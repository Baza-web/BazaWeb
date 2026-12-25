"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/activityLog";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { PLAN_DETAILS, TRIAL_DAYS, isPaidPlan } from "@/lib/stripe";
import { tellPlatformOwner } from "@/lib/tellOwner";
import { isTryPlan } from "@/lib/upgradeRules";

type Result = { error?: string };

/** The money of the business is its Owner's decision, so nobody else may start or order anything here. */
async function ownerSession() {
  const session = await requireSession();
  if (!session.roles.includes("OWNER")) throw new Error("Forbidden");
  return session;
}

/** A free shop we have looked at. The database checks it again while writing, so two taps are one start. */
const approvedFreeShop = (id: string) => ({ id, tools: { equals: ["shop"] }, marketStatus: "APPROVED" as const, practiceFilledAt: null });

/** Opens the whole system for some days, once. No card, and nothing to cancel: it closes by itself. */
export async function startFreeDays(plan: string): Promise<Result> {
  const session = await ownerSession();
  if (!isTryPlan(plan)) return { error: "Choose Starter or Growth to try." };
  const { count } = await db.business.updateMany({
    where: { ...approvedFreeShop(session.businessId), trialEndsAt: null },
    // The short menu: made for gem sellers, and closer to the shop they know. Settings has the full one.
    data: { trialPlan: plan, trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000), simpleMenu: true },
  });
  if (count === 0) return { error: "The free days can't be started. Load this page again to see why." };
  const { label } = PLAN_DETAILS[plan];
  await logActivity(session, { action: "PLAN_TRIED", entityType: "BUSINESS", entityId: session.businessId, entityLabel: session.businessName, summary: `Started ${TRIAL_DAYS} free days of ${label}` });
  after(() => tellPlatformOwner({ title: "A shop is trying the full system", body: `${session.businessName} started ${TRIAL_DAYS} free days of ${label}.`, link: "/platform-admin/shops" }));
  revalidatePath("/", "layout");
  redirect("/settings/plan?started=1");
}

/** Says which plan the shop wants. Charges nobody: we write to them, and switch it on when the money is there. */
export async function orderPlan(plan: string): Promise<Result> {
  const session = await ownerSession();
  if (!isPaidPlan(plan)) return { error: "Choose one of the three plans." };
  const { count } = await db.business.updateMany({ where: { ...approvedFreeShop(session.businessId), OR: [{ askedPlan: null }, { askedPlan: { not: plan } }] }, data: { askedPlan: plan, askedPlanAt: new Date() } });
  if (count > 0) {
    const { label, priceLabel } = PLAN_DETAILS[plan];
    await logActivity(session, { action: "PLAN_ORDERED", entityType: "BUSINESS", entityId: session.businessId, entityLabel: session.businessName, summary: `Ordered ${label} (${priceLabel})` });
    after(() => tellPlatformOwner({ title: "A shop wants the full system", body: `${session.businessName} ordered ${label}, ${priceLabel}.`, link: "/platform-admin/shops" }));
  }
  revalidatePath("/", "layout");
  redirect("/settings/plan");
}

export async function takeOrderBack(): Promise<Result> {
  const session = await ownerSession();
  await db.business.updateMany({ where: { id: session.businessId, askedPlan: { not: null } }, data: { askedPlan: null, askedPlanAt: null } });
  revalidatePath("/", "layout");
  redirect("/settings/plan");
}
