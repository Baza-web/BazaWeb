"use server";

import { isCurrencyCode } from "@/lib/currency";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db, unscopedDb } from "@/lib/db";
import { deletePractice, fillPractice, NotPracticeError } from "@/lib/practice";
import { firstBusinessId, requirePlatformSuperadmin } from "@/lib/platformAdmin";
import { cleanTools, onlyFreeShop } from "@/lib/tools";
import { warnPlatformOwner } from "@/lib/tellOwner";
import { addToClients } from "@/lib/upgrade";
import { BusinessHasDataError, BusinessSlugTakenError, deleteBusinessPermanently, provisionBusiness } from "@/lib/provisioning";

const planSchema = z.enum(["FREE", "STARTER", "BASIC", "PRO"]);
const statusSchema = z.enum(["ACTIVE", "CANCELED"]);

/** "Whole system" = no list. "Only these tools" needs at least one tick; null = none was ticked. */
function chosenTools(formData: FormData) {
  if (formData.get("access") !== "TOOLS") return [];
  const tools = cleanTools(formData.getAll("tools").map(String));
  return tools.length > 0 ? tools : null;
}
const NO_TOOL_TICKED = "Tick at least one tool, or choose the whole system.";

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
  const practice = formData.get("practice") === "on";
  // Every page open, so there is something to show. Which tools it has is still the choice below it.
  const plan = practice ? "PRO" : planSchema.catch("FREE").parse(formData.get("plan"));
  const tools = chosenTools(formData);
  if (!tools) redirect("/platform-admin?error=" + encodeURIComponent(NO_TOOL_TICKED));
  const currency = formData.get("currency");
  if (!isCurrencyCode(currency)) redirect("/platform-admin?error=" + encodeURIComponent("Choose the currency of their accounts."));

  if (!businessName || !ownerEmail || !ownerPassword) {
    redirect("/platform-admin?error=" + encodeURIComponent("Business name, owner email, and a password are all required."));
  }

  let result;
  try {
    result = await provisionBusiness({ businessName, ownerEmail, ownerPassword, ownerName, branchName, subdomainEnabled, simpleMenu, currency, tools, plan, practice });
  } catch (err) {
    const message = err instanceof BusinessSlugTakenError ? err.message : (err as Error).message;
    redirect("/platform-admin?error=" + encodeURIComponent(message));
  }

  if (practice) {
    try {
      await fillPractice(result.business.id);
    } catch (err) {
      console.error("Filling a new practice account failed", err);
      await deletePractice(result.business.id);
      redirect("/platform-admin?error=" + encodeURIComponent("The practice account could not be filled, so it was not created. Try again."));
    }
  }

  revalidatePath("/platform-admin");
  if (practice) {
    redirect("/platform-admin?message=" + encodeURIComponent(`Practice account "${result.business.name}" is ready. Sign in as ${result.owner.email} with the password you just set.`));
  }
  redirect(
    "/platform-admin?message=" +
      encodeURIComponent(
        `"${result.business.name}" created. Give ${result.owner.email} the password you just set — they can sign in right away. Next: open them in Clients and write down what they pay.`,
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
  const tools = chosenTools(formData);
  if (!tools) redirect("/platform-admin?error=" + encodeURIComponent(`${name}: ${NO_TOOL_TICKED}`));
  if (tools.length > 0 && businessId === (await firstBusinessId())) {
    redirect("/platform-admin?error=" + encodeURIComponent(`"${name}" is your own business and always has the whole system.`));
  }

  // Keep the original approval date and approver when nothing changed.
  const current = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { tradeApprovedAt: true, practiceFilledAt: true, grantedFree: true } });
  if (tradeApproved && current.practiceFilledAt) {
    redirect("/platform-admin?error=" + encodeURIComponent(`"${name}" is a practice account. Real dealers must not see made-up stones, so it can't join the trade room.`));
  }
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
      tools,
      // With more than the free shop, an order for it is done.
      ...(onlyFreeShop(tools) ? {} : { askedPlan: null, askedPlanAt: null }),
      subscriptionStatus,
      grantedFree,
      grantedByEmail: grantedFree ? session.email : null,
      grantedAt: grantedFree ? new Date() : null,
      subdomainEnabled,
    },
  });

  if (grantedFree !== current.grantedFree) {
    after(() => warnPlatformOwner({ title: grantedFree ? "A free subscription was given" : "A free subscription was ended", body: `${name}: by ${session.email}. If that wasn't you, change your password now.`, link: "/platform-admin" }));
  }

  // A free shop that takes something more becomes a client: it goes on the list where prices are written down.
  if (!current.practiceFilledAt && !onlyFreeShop(tools)) await addToClients(businessId);

  revalidatePath("/platform-admin");
}

/**
 * Permanently deletes a business — only reachable after typing its exact
 * slug as confirmation, and only actually succeeds if the business is empty
 * (see deleteBusinessPermanently's own doc comment for why that's enforced
 * by the database rather than hand-rolled here) or a practice account.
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
    await (business.practiceFilledAt ? deletePractice(businessId) : deleteBusinessPermanently(businessId));
  } catch (err) {
    const message = err instanceof BusinessHasDataError ? err.message : (err as Error).message;
    redirect("/platform-admin?error=" + encodeURIComponent(message));
  }

  revalidatePath("/platform-admin");
  redirect("/platform-admin?message=" + encodeURIComponent(`"${business.name}" was permanently deleted.`));
}

/** Empties a practice account and fills it with records up to today. fillPractice refuses a real business. */
export async function refillPractice(businessId: string, formData: FormData) {
  await requirePlatformSuperadmin();
  const business = await db.business.findUnique({ where: { id: businessId }, select: { name: true } });
  const name = business?.name ?? "That business";
  if (formData.get("sure") !== "on") redirect("/platform-admin?error=" + encodeURIComponent(`Tick the box to fill "${name}" again.`));

  let problem: string | undefined;
  try {
    await fillPractice(businessId);
  } catch (err) {
    if (!(err instanceof NotPracticeError)) console.error("Filling a practice account again failed", err);
    problem = err instanceof NotPracticeError ? err.message : `"${name}" could not be filled again, and nothing in it changed. Someone may be using it. Try again in a minute.`;
  }
  revalidatePath("/platform-admin");
  redirect(problem ? "/platform-admin?error=" + encodeURIComponent(problem) : "/platform-admin?message=" + encodeURIComponent(`"${name}" is filled again with records up to today.`));
}
