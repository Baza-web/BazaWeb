"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRunShop } from "@/lib/myShop";
import { newContactNumber } from "@/lib/marketTrust";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { canManageIntegrations, canPublishItems } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { itemVisibility } from "@/lib/itemVisibility";

const MAX_AT_ONCE = 500;

const schema = z.object({
  itemIds: z.array(z.string().min(1).max(60)).min(1).max(MAX_AT_ONCE),
  visibility: z.enum(["SHOP", "TRADE", "PUBLIC"]),
});

/** Only this page's own filters are carried back, whatever was bound. */
function filters(back: string): URLSearchParams {
  const from = new URLSearchParams(back);
  const params = new URLSearchParams();
  for (const key of ["show", "q", "brand"]) if (from.get(key)) params.set(key, from.get(key)!.slice(0, 80));
  return params;
}

/**
 * Sets who can see every ticked item. The ids come from the browser, but
 * `db` adds this business to the filter, so another business's id matches
 * nothing. Sold items are left alone: nobody sees them either way.
 */
export async function setItemsVisibility(back: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canPublishItems(session.roles)) throw new Error("Forbidden");

  const params = filters(back);

  const parsed = schema.safeParse({ itemIds: formData.getAll("itemId").map(String), visibility: formData.get("visibility") });
  if (!parsed.success) {
    params.set("error", formData.getAll("itemId").length === 0 ? "Tick at least one stone or item first." : "Choose who can see the ticked items.");
    redirect(`/inventory/marketplace?${params}`);
  }

  const { itemIds, visibility } = parsed.data;
  const where = { id: { in: itemIds }, status: { not: "SOLD" as const }, visibility: { not: visibility } };
  const changing = await db.inventoryItem.findMany({ where, select: { id: true, sku: true, visibility: true } });
  await db.inventoryItem.updateMany({ where: { id: { in: changing.map((i) => i.id) } }, data: { visibility } });

  const label = itemVisibility(visibility).label;
  await Promise.all(
    changing.map((item) =>
      logActivity(session, {
        action: "ITEM_VISIBILITY_CHANGED",
        entityType: "INVENTORY",
        entityId: item.id,
        entityLabel: item.sku,
        summary: `Who can see ${item.sku}: ${itemVisibility(item.visibility).label} → ${label}`,
      }),
    ),
  );

  revalidatePath("/inventory", "layout");
  params.set(
    "message",
    changing.length === 0 ? `Nothing to change: already set to ${label}.` : `${changing.length} item${changing.length === 1 ? "" : "s"} set to ${label}.`,
  );
  redirect(`/inventory/marketplace?${params}`);
}

/** Divides the stock: every ticked item becomes this brand's, and so is in its shop if it has one. */
export async function setItemsBrand(back: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session)) throw new Error("Forbidden");
  const params = filters(back);
  const itemIds = z.array(z.string().min(1).max(60)).min(1).max(MAX_AT_ONCE).safeParse(formData.getAll("itemId").map(String));
  const chosen = String(formData.get("toBrand") ?? "");
  const brand = chosen && chosen !== "none" ? await db.brand.findFirst({ where: { id: chosen, active: true }, select: { id: true, name: true } }) : null;
  if (!itemIds.success || (!brand && chosen !== "none")) {
    params.set("error", !itemIds.success ? "Tick at least one stone or item first." : "Choose the brand for the ticked items.");
    redirect(`/inventory/marketplace?${params}`);
  }
  const to = brand?.id ?? null;
  const items = await db.inventoryItem.findMany({ where: { id: { in: itemIds.data }, status: { not: "SOLD" } }, select: { id: true, sku: true, brandId: true, brand: { select: { name: true } } } });
  const changing = items.filter((i) => i.brandId !== to);
  await db.inventoryItem.updateMany({ where: { id: { in: changing.map((i) => i.id) } }, data: { brandId: to } });
  const label = brand?.name ?? "No brand";
  await Promise.all(
    changing.map((item) => logActivity(session, { action: "ITEM_BRAND_CHANGED", entityType: "INVENTORY", entityId: item.id, entityLabel: item.sku, summary: `Brand of ${item.sku}: ${item.brand?.name ?? "No brand"} → ${label}` })),
  );
  revalidatePath("/inventory", "layout");
  params.set("message", changing.length === 0 ? `Nothing to change: already ${label}.` : `${changing.length} item${changing.length === 1 ? "" : "s"} moved to ${label}.`);
  redirect(`/inventory/marketplace?${params}`);
}

/** Opens the business's shop to buyers (src/app/(app)/inventory/marketplace/OpenToBuyers.tsx). Whether we look at the shop first is decided elsewhere (marketStatus). */
export async function openToBuyers(form: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const page = form.get("back") === "collections" ? "/inventory/marketplace/collections" : "/inventory/marketplace";
  const say = (kind: "error" | "message", text: string): never => redirect(`${page}?${kind}=${encodeURIComponent(text)}`);
  const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { subdomainEnabled: true, practiceFilledAt: true } });
  if (business.practiceFilledAt || !(business.subdomainEnabled || (await isPlatformSuperadmin(session)))) say("error", "Write to us on the Help page and we open your shop with you.");
  const number = String(form.get("number") ?? "").replace(/\D/g, "");
  if (number && !/^\d{8,15}$/.test(number)) say("error", "That WhatsApp number doesn't look right. Start with the country code, for example 94771234567.");
  await db.business.update({ where: { id: session.businessId }, data: { storefrontEnabled: true, ...(await newContactNumber(session.businessId, number || null)) } });
  await logActivity(session, { action: "SHOP_OPENED", entityType: "BUSINESS", entityId: session.businessId, entityLabel: session.businessName, summary: "Opened the shop to buyers on the marketplace" });
  revalidatePath("/", "layout");
  say("message", "Your shop is open to buyers.");
}
