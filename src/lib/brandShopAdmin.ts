import "server-only";
import type { Prisma } from "@prisma/client";
import { BRAND_FACE, brandShopName, inShop, isShown, type ShopKey } from "./brandShops";
import { db, unscopedDb } from "./db";
import { marketUrl } from "./externalApp";
import { slugify } from "./provisioning";
import { shopOrdersWaiting } from "./marketOrders";

/** The owner's side of the brand shops (src/lib/brandShops.ts): one shop each, seen the way its shop owner would. */

/** In the address of an owner's page: the business's own shop. */
export const MAIN = "main";

/** Not the address of any business or of another brand: both are looked up at /shops/<slug>. */
async function freeSlug(brandId: string, name: string, businessSlug: string): Promise<string> {
  const base = slugify(name).slice(0, 50);
  for (const slug of [base, `${base}-${businessSlug}`, `${base}-${brandId.slice(-6).toLowerCase()}`]) {
    // Whether a slug is free depends on every business, so not on this one's own rows alone.
    const [business, brand] = await Promise.all([db.business.findUnique({ where: { slug }, select: { id: true } }), unscopedDb.brand.findFirst({ where: { marketSlug: slug, id: { not: brandId } }, select: { id: true } })]);
    if (!business && !brand) return slug;
  }
  return `${base}-${brandId.toLowerCase()}`;
}

/** Opens a brand's shop. Its web address is made once and kept, so links that were sent round go on working. */
export async function openBrandShop(businessId: string, brandId: string): Promise<{ name: string } | { error: string }> {
  const [business, brand] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, slug: true } }),
    db.brand.findFirst({ where: { id: brandId }, select: BRAND_FACE }),
  ]);
  if (!brand) return { error: "This brand isn't there any more." };
  if (brand.name.trim().toLowerCase() === business.name.trim().toLowerCase()) return { error: `${business.name} already is your main shop, so it needs no second one.` };
  const marketSlug = brand.marketSlug ?? (await freeSlug(brand.id, brandShopName(brand), business.slug));
  await db.brand.updateMany({ where: { id: brand.id }, data: { marketOn: true, active: true, marketSlug } });
  return { name: brandShopName(brand) };
}

const BUYERS_SEE = { visibility: "PUBLIC", status: "IN_STOCK", quantity: { gt: 0 }, marketBlockedNote: null } as const satisfies Prisma.InventoryItemWhereInput;

export type OwnShop = {
  /** "main", or the brand's id. */
  id: string;
  key: ShopKey;
  name: string;
  slug: string | null;
  logoUrl: string | null;
  about: string | null;
  /** The brand's shop is on; the main shop always is. */
  on: boolean;
  /** Its page for buyers, while it is open. */
  href: string | null;
  forSale: number;
  /** In stock, and buyers don't see it. */
  hidden: number;
  waiting: number;
};

/** Every shop of the business, the main one first. `only`: just that one. */
export async function ownShops(businessId: string, only?: string): Promise<OwnShop[]> {
  const [business, brands] = await Promise.all([
    db.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, slug: true, logoUrl: true } }),
    only === MAIN ? [] : db.brand.findMany({ where: only ? { id: only } : {}, select: { ...BRAND_FACE, marketAbout: true }, orderBy: [{ marketOn: "desc" }, { name: "asc" }] }),
  ]);
  const base = marketUrl()?.replace(/\/$/, "");
  const shops = [
    ...(only && only !== MAIN ? [] : [{ id: MAIN, name: business.name, slug: business.slug as string | null, logoUrl: business.logoUrl, about: null as string | null, on: true }]),
    ...brands
      .filter((b) => only || isShown(b) || b.name.trim().toLowerCase() !== business.name.trim().toLowerCase())
      .map((b) => ({ id: b.id, name: brandShopName(b), slug: b.marketSlug, logoUrl: b.marketLogoUrl, about: b.marketAbout, on: isShown(b) })),
  ];
  return Promise.all(
    shops.map(async (s) => {
      const key: ShopKey = { businessId, brandId: s.id === MAIN ? null : s.id };
      const own = inShop(key);
      const [forSale, stock, waiting] = await Promise.all([
        db.inventoryItem.count({ where: { AND: [own, BUYERS_SEE] } }),
        db.inventoryItem.count({ where: { AND: [own, { status: "IN_STOCK", quantity: { gt: 0 } }] } }),
        shopOrdersWaiting(businessId, key.brandId),
      ]);
      return { ...s, key, forSale, hidden: stock - forSale, waiting, href: s.on && base ? `${base}/shops/${s.slug}` : null };
    }),
  );
}
