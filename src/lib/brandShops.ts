import type { Prisma } from "@prisma/client";

/**
 * A house brand's own shop on the marketplace (Brand.marketOn), at
 * /shops/<marketSlug>. The business behind it stays the seller: its orders,
 * WhatsApp number, reviews and checks are the business's, and buyers read whose
 * brand it is. Pieces without a brand, or of a brand whose shop is off, are in
 * the business's own shop, so no public piece is ever in none.
 * No database here, so it can be tested on its own.
 */
export const SHOWN_BRAND = { marketOn: true, active: true, marketSlug: { not: null } } as const satisfies Prisma.BrandWhereInput;
const NOT_SHOWN = [{ brandId: null }, { brand: { is: { OR: [{ marketOn: false }, { active: false }, { marketSlug: null }] } } }] satisfies Prisma.InventoryItemWhereInput[];

/** One shop a buyer can open. `brandId` null = the business's own. */
export type ShopKey = { businessId: string; brandId: string | null };

export const inShop = (shop: ShopKey): Prisma.InventoryItemWhereInput => (shop.brandId ? { businessId: shop.businessId, brandId: shop.brandId } : { businessId: shop.businessId, OR: NOT_SHOWN });

/** Everything else. Written out, because "not this brand" leaves out pieces without any in SQL. */
export const outsideShop = (shop: ShopKey): Prisma.InventoryItemWhereInput => ({
  OR: [{ businessId: { not: shop.businessId } }, ...(shop.brandId ? [{ brandId: null }, { brandId: { not: shop.brandId } }] : [{ brand: { is: SHOWN_BRAND } }])],
});

export const BRAND_FACE = { id: true, name: true, active: true, marketOn: true, marketSlug: true, marketName: true, marketLogoUrl: true } as const satisfies Prisma.BrandSelect;
type BrandFace = Prisma.BrandGetPayload<{ select: typeof BRAND_FACE }>;

export const brandShopName = (brand: { name: string; marketName: string | null }) => brand.marketName || brand.name;
export const isShown = (brand: Pick<BrandFace, "active" | "marketOn" | "marketSlug">) => brand.marketOn && brand.active && Boolean(brand.marketSlug);

export type ShopFace = {
  name: string;
  slug: string;
  logoUrl: string | null;
  brandId: string | null;
  /** The business behind a brand's shop; null for the business's own shop. */
  by: string | null;
};

/** Which shop a piece is in, as a buyer sees it. */
export function shopFace(business: { name: string; slug: string; logoUrl: string | null }, brand: BrandFace | null): ShopFace {
  if (!brand || !isShown(brand)) return { name: business.name, slug: business.slug, logoUrl: business.logoUrl, brandId: null, by: null };
  return { name: brandShopName(brand), slug: brand.marketSlug!, logoUrl: brand.marketLogoUrl, brandId: brand.id, by: business.name };
}

/** One from each shop in turn, each shop's own order kept, so a shop that adds 300 pieces in a day doesn't fill the front page. */
export function mixShops<T extends { business: { slug: string } }>(listings: T[], take: number): T[] {
  const shops = new Map<string, T[]>();
  for (const l of listings) shops.set(l.business.slug, [...(shops.get(l.business.slug) ?? []), l]);
  const mixed: T[] = [];
  for (let turn = 0; mixed.length < Math.min(take, listings.length); turn++) for (const own of shops.values()) if (own[turn] && mixed.length < take) mixed.push(own[turn]);
  return mixed;
}
