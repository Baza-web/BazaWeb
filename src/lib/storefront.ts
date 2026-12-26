import "server-only";
import { cookies, headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { unscopedDb } from "./db";
import { askingPrice, asCurrency, type CurrencyCode, type Price } from "./currency";
import { BRAND_FACE, SHOWN_BRAND, inShop, outsideShop, shopFace, type ShopFace, type ShopKey } from "./brandShops";
import { houseShop, isHouse } from "./houseShops";
import { finishesOf, type Finish } from "./plating";
import { publicCertificatesForItems, type PublicCertificate } from "./gemlabPublic";
import { publicReportsForItems } from "./stoneReports";
import type { OutsideReport } from "./stoneReportRules";
import { choicesOf, startsAt, type Choice } from "./choices";
import { GEM_DETAIL_SELECT } from "@/lib/gemDetails";
import { canOpen } from "./tools";
import { shopRatings } from "./marketTrust";
import { isCheckedSeller, type Rating } from "./marketTrustRules";
import { SHOP_POLICIES, policiesOf, type ShopPolicies } from "./shopPolicies";
import { SAVED_COOKIE, categoriesForWord, parseSaved, searchWords, type MarketCategory } from "./marketSearch";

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
    select: { id: true, name: true, slug: true, logoUrl: true, active: true, storefrontEnabled: true, whatsappContactNumber: true, currency: true, practiceFilledAt: true, marketStatus: true },
  });
  if (!business || !business.active || !business.storefrontEnabled || business.practiceFilledAt || business.marketStatus !== "APPROVED") return null;

  return { id: business.id, name: business.name, slug: business.slug, logoUrl: business.logoUrl, whatsappContactNumber: business.whatsappContactNumber, currency: asCurrency(business.currency) };
}

/** A wa.me link pre-filled with an enquiry about one item. Null if the business hasn't set a contact number. */
export function buildWhatsAppLink(whatsappContactNumber: string | null, itemName: string, sku: string, seenOn = "your online storefront"): string | null {
  if (!whatsappContactNumber) return null;
  const text = `Hi, I'm interested in ${itemName} (SKU: ${sku}) from ${seenOn}.`;
  return `https://wa.me/${whatsappContactNumber}?text=${encodeURIComponent(text)}`;
}

/** A wa.me link to a shop, not about one piece. */
export function buildShopWhatsAppLink(whatsappContactNumber: string | null, shopName: string): string | null {
  if (!whatsappContactNumber) return null;
  return `https://wa.me/${whatsappContactNumber}?text=${encodeURIComponent(`Hi ${shopName}, I found your shop on GemLog Marketplace.`)}`;
}

/**
 * The one rule for what a stranger may see, used by every public page: the
 * owner made it Public, it is in stock, and the business is active with its
 * public shop switched on, and the platform owner has not held it back. Never build a public query without it.
 */
export const PUBLIC_ITEM = {
  visibility: "PUBLIC",
  status: "IN_STOCK",
  quantity: { gt: 0 },
  marketBlockedNote: null, // taken off by the platform owner after a report
  business: { active: true, storefrontEnabled: true, marketStatus: "APPROVED", practiceFilledAt: null }, // made-up pieces are never offered to the public
} as const satisfies Prisma.InventoryItemWhereInput;

/** The marketplace's own address only (see src/middleware.ts): its pages show every shop, so they don't exist on one shop's address. */
export async function isMarketplaceHost(): Promise<boolean> {
  return (await headers()).get("x-gemflow-home") === "1";
}

/** GemLog OS's own address, once the marketplace has another one. Not the owner's ERP address, nor a business's own. */
export async function isGemLogOsHost(): Promise<boolean> {
  return (await headers()).get("x-gemflow-os") === "1";
}

/** The marketplace's address, while GemLog OS has another one: a seller's pages wear the marketplace's look here (src/app/(app)/layout.tsx). */
export async function isMarketApart(): Promise<boolean> {
  return (await headers()).get("x-gemflow-apart") === "1";
}

export async function savedItemIds(): Promise<string[]> {
  return parseSaved((await cookies()).get(SAVED_COOKIE)?.value);
}

const LISTING_SELECT = {
  id: true,
  sku: true,
  name: true,
  category: true,
  sellingPrice: true,
  priceCurrency: true,
  sellingPriceCurrency: true,
  publicShowPrice: true,
  images: true,
  spinFull: true,
  gemstoneType: true,
  caratWeight: true,
  metalType: true,
  metalPurity: true,
  certification: true,
  choiceNames: true,
  choicePrices: true,
  createdAt: true,
  ...GEM_DETAIL_SELECT,
  businessId: true,
  business: { select: { name: true, slug: true, logoUrl: true, currency: true, marketChecks: true } },
  brand: { select: BRAND_FACE },
} as const satisfies Prisma.InventoryItemSelect;

type ListingRow = Prisma.InventoryItemGetPayload<{ select: typeof LISTING_SELECT }>;

export type MarketplaceListing = {
  itemId: string;
  sku: string;
  name: string;
  category: string;
  /** null = the owner chose "Price on request"; the amount never leaves the server. */
  price: Price | null;
  /** It comes in several metals or sizes, and the price is only that of the cheapest. */
  from: boolean;
  image: string | null;
  /** Buyers can turn it all the way round (src/lib/spin.ts). */
  spin: boolean;
  /** What the owner stated about the stone and the metal; null where they said nothing. */
  gemstoneType: string | null;
  caratWeight: number | null;
  color: string | null;
  origin: string | null;
  treatment: string | null;
  dimensionsMm: string | null;
  metal: string | null;
  certification: string | null;
  createdAt: Date;
  /** The shop it is in: the business's own, or its brand's (src/lib/brandShops.ts). */
  business: { name: string; slug: string; checked: boolean };
  /** Valid, recently confirmed certificates of labs on GemLab OS — number, lab, type and verify link only (see gemlabPublic.ts). */
  certificates: PublicCertificate[];
  /** Reports of other labs (src/lib/stoneReports.ts). */
  reports: OutsideReport[];
};

/** From the ERP's stored copy of certificates only — a public page view never calls the lab. */
async function toListings(items: ListingRow[]): Promise<MarketplaceListing[]> {
  const [certificates, reports] = await Promise.all([publicCertificatesForItems(items.map((item) => ({ id: item.id, businessId: item.businessId }))), publicReportsForItems(items)]);
  return items.map((item) => ({ item, face: shopFace(item.business, item.brand), price: item.publicShowPrice ? askingPrice(item, asCurrency(item.business.currency)) : null })).map(({ item, price, face }) => ({
    itemId: item.id,
    sku: item.sku,
    name: item.name,
    category: item.category,
    price,
    from: startsAt(choicesOf(item, price)),
    image: item.images[0] ?? null,
    spin: item.spinFull,
    gemstoneType: item.gemstoneType,
    caratWeight: item.caratWeight,
    color: item.color,
    origin: item.origin,
    treatment: item.treatment,
    dimensionsMm: item.dimensionsMm,
    metal: [item.metalType, item.metalPurity].filter(Boolean).join(" ") || null,
    certification: item.certification,
    createdAt: item.createdAt,
    business: { name: face.name, slug: face.slug, checked: isCheckedSeller(item.business.marketChecks) },
    certificates: certificates.get(item.id) ?? [],
    reports: reports.get(item.id) ?? [],
  }));
}

/** One page view never reads more rows than this, however large the marketplace gets. */
const MAX_LISTINGS = 1000;

/**
 * Public pieces across every business (or one, or one shop, or a list of ids). Unscoped by
 * design: this is the one place in the app meant to cross business boundaries,
 * and only through PUBLIC_ITEM and the public columns in LISTING_SELECT.
 * Search covers what the page itself shows, never notes, costs or hidden prices.
 */
export async function listMarketplaceListings({
  q = "",
  category = null,
  businessId,
  shop,
  notShop,
  ids,
  notId,
  take = MAX_LISTINGS,
}: { q?: string; category?: MarketCategory | null; businessId?: string; shop?: ShopKey; notShop?: ShopKey; ids?: string[]; notId?: string; take?: number } = {}): Promise<MarketplaceListing[]> {
  // % and _ mean "anything" to the database; a buyer typing them means the character.
  const has = (word: string) => ({ contains: word.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });
  const AND: Prisma.InventoryItemWhereInput[] = searchWords(q).map((word) => ({
    OR: [
      { name: has(word) }, { sku: has(word) }, { gemstoneType: has(word) }, { color: has(word) }, { origin: has(word) },
      { treatment: has(word) }, { cut: has(word) }, { metalType: has(word) }, { business: { name: has(word) } },
      { brand: { is: { ...SHOWN_BRAND, OR: [{ name: has(word) }, { marketName: has(word) }] } } },
      { category: { in: categoriesForWord(word) } },
    ],
  }));
  if (businessId) AND.push({ businessId });
  if (shop) AND.push(inShop(shop));
  if (notShop) AND.push(outsideShop(notShop));
  if (ids) AND.push({ id: { in: ids } });
  if (notId) AND.push({ id: { not: notId } });
  if (category) AND.push({ category: category.category });
  const items = await unscopedDb.inventoryItem.findMany({
    where: { ...PUBLIC_ITEM, AND },
    select: LISTING_SELECT,
    orderBy: { createdAt: "desc" },
    take: Math.min(take, MAX_LISTINGS),
  });
  return toListings(items);
}

/** Which categories have something in them, each with the photo of its newest piece. */
export async function marketplaceCategories(): Promise<Map<string, string | null>> {
  const [stocked, photos] = await Promise.all([
    unscopedDb.inventoryItem.findMany({ where: PUBLIC_ITEM, distinct: ["category"], select: { category: true } }),
    unscopedDb.inventoryItem.findMany({
      where: { ...PUBLIC_ITEM, images: { isEmpty: false } },
      distinct: ["category"],
      orderBy: { createdAt: "desc" },
      select: { category: true, images: true },
    }),
  ]);
  const photo = new Map(photos.map((p) => [p.category as string, p.images[0]]));
  return new Map(stocked.map((s) => [s.category, photo.get(s.category) ?? null]));
}

export type MarketplaceShop = {
  id: string;
  brandId: string | null;
  name: string;
  slug: string;
  logoUrl: string | null;
  /** Whose brand it is; null for a business's own shop. */
  by: string | null;
  about: string | null;
  whatsappContactNumber: string | null;
  marketChecks: string[];
  policies: ShopPolicies;
  rating: Rating | null;
  pieces: number;
  /** Photo of its newest piece. */
  photo: string | null;
};

const MOST_SHOPS = 24;
const brandLogo = (businessId: string, face: ShopFace) => (face.by ? (houseShop(businessId, face.name)?.logo ?? null) : null);

/**
 * Shops with at least one public piece, a business's own and its brands' alike.
 * A shop with none is not listed. With a `slug`, only the one at that address:
 * a business whose pieces are all in its brands' shops still has its page,
 * which leads to those.
 */
export async function marketplaceShops({ slug, businessId }: { slug?: string; businessId?: string } = {}): Promise<MarketplaceShop[]> {
  const { business, ...item } = PUBLIC_ITEM;
  const seller = { id: true, name: true, slug: true, logoUrl: true, whatsappContactNumber: true, marketChecks: true, ...SHOP_POLICIES } as const;
  const [owners, brands] = await Promise.all([
    unscopedDb.business.findMany({ where: { ...business, slug, id: businessId, inventoryItems: { some: item } }, select: seller, orderBy: { name: "asc" }, take: MOST_SHOPS }),
    unscopedDb.brand.findMany({
      where: { AND: [SHOWN_BRAND, slug ? { marketSlug: slug } : {}], business: { is: business }, businessId, inventoryItems: { some: item } },
      select: { ...BRAND_FACE, marketAbout: true, business: { select: seller } },
      orderBy: { name: "asc" },
      take: MOST_SHOPS,
    }),
  ]);
  const found = [...owners.map((b) => ({ business: b, face: shopFace(b, null), about: null as string | null })), ...brands.map((b) => ({ business: b.business, face: shopFace(b.business, b), about: b.marketAbout }))];
  const [ratings, ...pieces] = await Promise.all([
    shopRatings([...new Set(found.map((s) => s.business.id))]),
    ...found.map(async (s) => {
      const where = { ...PUBLIC_ITEM, AND: [inShop({ businessId: s.business.id, brandId: s.face.brandId })] };
      const [count, newest] = await Promise.all([unscopedDb.inventoryItem.count({ where }), unscopedDb.inventoryItem.findFirst({ where: { ...where, images: { isEmpty: false } }, orderBy: { createdAt: "desc" }, select: { images: true } })]);
      return { count, photo: newest?.images[0] ?? null };
    }),
  ]);
  return found
    .map(({ business: b, face, about }, i) => ({ id: b.id, ...face, logoUrl: face.logoUrl ?? brandLogo(b.id, face), about, whatsappContactNumber: b.whatsappContactNumber, marketChecks: b.marketChecks, policies: policiesOf(b), rating: ratings.get(b.id) ?? null, pieces: pieces[i].count, photo: pieces[i].photo }))
    .filter((shop) => shop.pieces > 0 || slug)
    .sort((a, b) => a.name.localeCompare(b.name));
}

const DETAIL_SELECT = {
  ...LISTING_SELECT,
  spinFiles: true,
  quantity: true,
  grossWeightG: true,
  clarity: true,
  cut: true,
  onlineDescription: true,
  business: { select: { id: true, name: true, slug: true, currency: true, logoUrl: true, whatsappContactNumber: true, tools: true, marketChecks: true, ...SHOP_POLICIES } },
} as const satisfies Prisma.InventoryItemSelect;

export type PublicItem = Omit<Prisma.InventoryItemGetPayload<{ select: typeof DETAIL_SELECT }>, "sellingPrice" | "sellingPriceCurrency" | "priceCurrency" | "choiceNames" | "choicePrices" | "brand"> & {
  /** The shop it is in, whose name, address and logo `business` carries too. */
  shop: ShopFace;
  price: Price | null;
  /** What a buyer picks from, for example the metal. Empty for most pieces. */
  choices: Choice[];
  /** When the choices are plain silver and its plated colours: which each one is, in the same order. */
  finishes: Finish[] | null;
  /** What it is priced in, also when the price itself is on request. */
  currency: CurrencyCode;
  /** The shop has the page where orders are answered (src/lib/marketOrders.ts). */
  takesOrders: boolean;
  /** From the shop for personal pieces: a buyer can ask for their name on it. */
  personal: boolean;
  rating: Rating | null;
  certificates: PublicCertificate[];
  reports: OutsideReport[];
};

/** One public piece, by its id or by a shop and its SKU. Null when it isn't public (any more): the page answers "not found". */
export async function publicItem(which: { id: string } | { businessId: string; sku: string }): Promise<PublicItem | null> {
  const row = await unscopedDb.inventoryItem.findFirst({ where: { ...PUBLIC_ITEM, ...which }, select: DETAIL_SELECT });
  if (!row) return null;
  const { sellingPrice, sellingPriceCurrency, priceCurrency, choiceNames, choicePrices, brand, ...item } = row;
  const face = shopFace(item.business, brand);
  const shop = { ...face, logoUrl: face.logoUrl ?? brandLogo(item.businessId, face) };
  const [certificates, reports, ratings] = await Promise.all([publicCertificatesForItems([{ id: item.id, businessId: item.businessId }]), publicReportsForItems([item]), shopRatings([item.businessId])]);
  const asked = askingPrice({ sellingPrice, sellingPriceCurrency, priceCurrency }, asCurrency(item.business.currency));
  const price = item.publicShowPrice ? asked : null;
  return {
    ...item,
    business: { ...item.business, name: shop.name, slug: shop.slug, logoUrl: shop.logoUrl },
    shop,
    price,
    choices: choicesOf({ choiceNames, choicePrices }, price),
    finishes: isHouse(item.businessId) ? finishesOf(choiceNames, item.metalType) : null,
    currency: asked.currency,
    takesOrders: canOpen(item.business.tools, "/market-orders"),
    personal: houseShop(item.businessId, shop.name)?.personal === true,
    rating: ratings.get(item.businessId) ?? null,
    certificates: certificates.get(item.id) ?? [],
    reports: reports.get(item.id) ?? [],
  };
}
