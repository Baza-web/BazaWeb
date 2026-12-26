"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FieldFormResult } from "@/components/FieldForm";
import { logActivity } from "@/lib/activityLog";
import { requireSessionOrRedirect, type ActiveSession } from "@/lib/auth";
import { openBrandShop } from "@/lib/brandShopAdmin";
import { db } from "@/lib/db";
import { initiateEdit } from "@/lib/editRequests";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { saveUploadedFile } from "@/lib/uploads";

const PAGE = "/inventory/marketplace/brands";
const MAX_LOGO = 5 * 1024 * 1024;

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
  const same = await db.brand.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } });
  if (same) return { error: "You have a brand with this name already. Open its shop in the list above.", field: "name" };
  const { status } = await initiateEdit(session, "BRAND", crypto.randomUUID(), name, `New brand: ${name}`, { name, __create: true });
  if (status !== "applied") return { error: "Your request for this brand was sent to the Owner. Open its shop once it is approved." };
  const brand = await db.brand.findFirstOrThrow({ where: { name }, select: { id: true } });
  const opened = await openBrandShop(session.businessId, brand.id);
  if ("error" in opened) return { error: opened.error, field: "name" };
  await note(session, brand.id, name, `Added the brand ${name} and opened its marketplace shop`);
  done(brand.id, "The shop is ready. Give it a logo, then put pieces in it.");
}

export async function saveBrandShop(brandId: string, formData: FormData): Promise<FieldFormResult> {
  const session = await brandSession();
  const brand = await ownBrand(brandId);
  if (!brand) return { error: "This brand isn't there any more." };
  const name = String(formData.get("marketName") ?? "").trim().replace(/\s+/g, " ");
  const about = String(formData.get("marketAbout") ?? "").replace(/\r\n/g, "\n").trim();
  if (name.length < 2 || name.length > 60) return { error: "Write the name buyers see, 2 to 60 letters.", field: "marketName" };
  if (about.length > 600) return { error: `That is ${about.length} letters; 600 fit.`, field: "marketAbout" };
  const logo = formData.get("logo");
  let marketLogoUrl: string | null | undefined;
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > MAX_LOGO) return { error: "This picture is too big. Use one under 5 MB.", field: "logo" };
    marketLogoUrl = await saveUploadedFile(logo, "logos");
    if (!marketLogoUrl) return { error: "This isn't a picture we can use. Choose a JPG, PNG or WebP.", field: "logo" };
  } else if (formData.get("noLogo") === "on") marketLogoUrl = null;
  await db.brand.updateMany({ where: { id: brand.id }, data: { marketName: name === brand.name ? null : name, marketAbout: about || null, ...(marketLogoUrl !== undefined ? { marketLogoUrl } : {}) } });
  await note(session, brand.id, brand.name, `Changed how buyers see the shop of ${brand.name}`);
  done(brand.id, "Saved.");
}
