import "server-only";
import { headers } from "next/headers";
import { unscopedDb } from "./db";
import { askingPrice, asCurrency, type CurrencyCode, type Price } from "./currency";
import { publicCertificatesForItems, type PublicCertificate } from "./gemlabPublic";
import { GEM_DETAIL_SELECT, gemDetailLine } from "@/lib/gemDetails";

export type StorefrontBusiness = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  whatsappContactNumber: string | null;
  currency: CurrencyCode;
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

  const business = await unscopedDb.business.findUnique({
    where: { slug: tenantSlug },
    select: { id: true, name: true, slug: true, logoUrl: true, active: true, storefrontEnabled: true, whatsappContactNumber: true, currency: true },
  });
  if (!business || !business.active || !business.storefrontEnabled) return null;

  return { id: business.id, name: business.name, slug: business.slug, logoUrl: business.logoUrl, whatsappContactNumber: business.whatsappContactNumber, currency: asCurrency(business.currency) };
}

/** A wa.me link pre-filled with an enquiry about one item. Null if the business hasn't set a contact number. */
export function buildWhatsAppLink(whatsappContactNumber: string | null, itemName: string, sku: string, seenOn = "your online storefront"): string | null {
  if (!whatsappContactNumber) return null;
  const text = `Hi, I'm interested in ${itemName} (SKU: ${sku}) from ${seenOn}.`;
  return `https://wa.me/${whatsappContactNumber}?text=${encodeURIComponent(text)}`;
}

export type MarketplaceListing = {
  itemId: string;
  sku: string;
  name: string;
  category: string;
  /** null = the owner chose "Price on request"; the amount never leaves the server. */
  price: Price | null;
  images: string[];
  /** "Blue Sapphire · 2.1 ct · Royal blue · Sri Lanka · Unheated", whatever of it the owner stated. */
  stone: string | null;
  business: { name: string; slug: string };
  /** Valid, recently confirmed GRL certificates — number, lab, type and verify link only (see gemlabPublic.ts). */
  certificates: PublicCertificate[];
};

/**
 * Builds this business's absolute storefront URL on its own subdomain — the
 * marketplace lives on the platform's bare GEMFLOW_HOME_HOST, a different
 * host than any one tenant's own, so every link out of it must be absolute.
 * Returns null if TENANT_SUBDOMAIN_SUFFIX isn't configured (a single-tenant
 * deployment has no tenant subdomains to link to, so the marketplace page
 * itself just doesn't render a link in that case).
 */
export function buildTenantShopUrl(slug: string, path = ""): string | null {
  const suffix = process.env.TENANT_SUBDOMAIN_SUFFIX;
  if (!suffix) return null;
  return `https://${slug}${suffix}/shop${path}`;
}

/**
 * Every PUBLIC, in-stock item across every business that has turned its
 * storefront on — read for the platform's own marketplace homepage (see
 * src/app/page.tsx), never for a tenant's own /shop (that one stays scoped
 * to resolveStorefrontBusiness's single business). Unscoped by design: this
 * is the one place in the app meant to cross tenant boundaries, deliberately
 * and only for these two public, non-sensitive fields (name, price).
 */
export async function listMarketplaceListings(): Promise<MarketplaceListing[]> {
  const items = await unscopedDb.inventoryItem.findMany({
    where: {
      visibility: "PUBLIC",
      status: "IN_STOCK",
      quantity: { gt: 0 },
      business: { active: true, storefrontEnabled: true },
    },
    select: {
      id: true,
      sku: true,
      name: true,
      category: true,
      sellingPrice: true,
      priceCurrency: true,
      sellingPriceCurrency: true,
      publicShowPrice: true,
      images: true,
      gemstoneType: true,
      caratWeight: true,
      ...GEM_DETAIL_SELECT,
      businessId: true,
      business: { select: { name: true, slug: true, currency: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  // From the ERP's stored copy only — a marketplace page view never calls the lab.
  const certificates = await publicCertificatesForItems(items.map((item) => ({ id: item.id, businessId: item.businessId })));

  return items.map((item) => ({
    itemId: item.id,
    sku: item.sku,
    name: item.name,
    category: item.category,
    price: item.publicShowPrice ? askingPrice(item, asCurrency(item.business.currency)) : null,
    images: item.images,
    stone: [item.gemstoneType, item.caratWeight ? `${item.caratWeight} ct` : null, gemDetailLine(item)].filter(Boolean).join(" · ") || null,
    business: { name: item.business.name, slug: item.business.slug },
    certificates: certificates.get(item.id) ?? [],
  }));
}
