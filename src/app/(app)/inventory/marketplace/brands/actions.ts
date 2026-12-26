"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldFormResult } from "@/components/FieldForm";
import { logActivity } from "@/lib/activityLog";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { newBrand, openBrandShop, saveShopFace } from "@/lib/brandShopAdmin";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";

const PAGE = "/inventory/marketplace/brands";

async function brandSession(): Promise<ActiveSession> {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageBrands(session.roles)) throw new Error("Forbidden");
  return session;
}

const note = (session: ActiveSession, brandId: string, name: string, summary: string) => logActivity(session, { action: "BRAND_SHOP", entityType: "BRAND", entityId: brandId, entityLabel: name, summary });
/** `db` adds this business to the filter, so another business's id finds nothing. */
const ownBrand = (id: string) => db.brand.findFirst({ where: { id: String(id) }, select: { id: true, name: true } });
const done = (id: string, message: string): never => {
  revalidatePath("/inventory", "layout");
  redirect(`${PAGE}/${id}?message=${encodeURIComponent(message)}`);
};

export async function setBrandShop(brandId: string, on: boolean) {
  const session = await brandSession();
  const brand = await ownBrand(brandId);
  if (!brand) redirect(PAGE);
  if (!on) {
    await db.brand.updateMany({ where: { id: brand.id }, data: { marketOn: false } });
    await note(session, brand.id, brand.name, `Closed the marketplace shop of ${brand.name}`);
    done(brand.id, "The shop is closed. Its pieces are now in your main shop.");
  }
  const opened = await openBrandShop(session.businessId, brand.id);
  if ("error" in opened) redirect(`${PAGE}/${brand.id}?error=${encodeURIComponent(opened.error)}`);
  await note(session, brand.id, brand.name, `Opened a marketplace shop for ${brand.name}`);
  done(brand.id, "The shop is open. Buyers see it in the list once it has a piece for sale.");
}

/** A new brand with a shop, in one step: the same brand as on the Brands page. */
export async function addBrandShop(formData: FormData): Promise<FieldFormResult> {
  const session = await brandSession();
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) return { error: "Write the name of the shop, 2 to 60 letters.", field: "name" };
  const brand = await newBrand(session, name);
  if ("error" in brand) return brand;
  const opened = await openBrandShop(session.businessId, brand.id);
  if ("error" in opened) return { error: opened.error, field: "name" };
  await note(session, brand.id, name, `Added the brand ${name} and opened its marketplace shop`);
  done(brand.id, "The shop is ready. Give it a logo, then put pieces in it.");
}

export async function saveBrandShop(brandId: string, formData: FormData): Promise<FieldFormResult> {
  const session = await brandSession();
  const brand = await ownBrand(brandId);
  if (!brand) return { error: "This brand isn't there any more." };
  const wrong = await saveShopFace(brand, formData);
  if (wrong) return wrong;
  await note(session, brand.id, brand.name, `Changed how buyers see the shop of ${brand.name}`);
  done(brand.id, "Saved.");
}
