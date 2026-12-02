import "server-only";
import { headers } from "next/headers";
import { db } from "./db";

export type StorefrontBusiness = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  whatsappContactNumber: string | null;
};

/**
 * Resolves which business a /shop visit belongs to from the x-tenant-slug
 * header middleware sets (see middleware.ts's tenantSlugFromHost) — the
 * same mechanism the login page uses. Returns null if there's no tenant
 * slug, no matching business, or that business hasn't turned its
 * storefront on; the page itself decides what to show for null (same
 * pattern as the public QR scan route's unscoped, explicit-filter lookup —
 * there's no session here, so no tenant context to rely on).
 */
export async function resolveStorefrontBusiness(): Promise<StorefrontBusiness | null> {
  const tenantSlug = (await headers()).get("x-tenant-slug");
  if (!tenantSlug) return null;

  const business = await db.business.findUnique({
    where: { slug: tenantSlug },
    select: { id: true, name: true, slug: true, logoUrl: true, active: true, storefrontEnabled: true, whatsappContactNumber: true },
  });
  if (!business || !business.active || !business.storefrontEnabled) return null;

  return { id: business.id, name: business.name, slug: business.slug, logoUrl: business.logoUrl, whatsappContactNumber: business.whatsappContactNumber };
}

/** A wa.me link pre-filled with an enquiry about one item. Null if the business hasn't set a contact number. */
export function buildWhatsAppLink(whatsappContactNumber: string | null, itemName: string, sku: string): string | null {
  if (!whatsappContactNumber) return null;
  const text = `Hi, I'm interested in ${itemName} (SKU: ${sku}) from your online storefront.`;
  return `https://wa.me/${whatsappContactNumber}?text=${encodeURIComponent(text)}`;
}
