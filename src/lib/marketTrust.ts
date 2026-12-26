import "server-only";
import type { MarketBuyer, Prisma } from "@prisma/client";
import { unscopedDb } from "./db";
import { tellBuyer, tellShop } from "./marketOrders";
import { mayReview, type Rating, type ReportReason } from "./marketTrustRules";
import type { PublicItem } from "./storefront";
import { tellPlatformOwner } from "./tellOwner";

/**
 * Reviews and reports on the marketplace. Like marketOrders.ts this works
 * across businesses, so every query names the side it is for: the shop's with
 * its businessId, the buyer's with their buyerId. What only the platform owner
 * may do is in src/app/platform-admin/shops/actions.ts.
 */
const db = unscopedDb;
type Outcome = { error?: string };

const SEEN = { hiddenAt: null } as const;

/** The average of every review buyers can see, per shop. Shops without one are left out. */
export async function shopRatings(businessIds: string[]): Promise<Map<string, Rating>> {
  if (businessIds.length === 0) return new Map();
  const rows = await db.marketReview.groupBy({ by: ["businessId"], where: { ...SEEN, businessId: { in: businessIds } }, _avg: { stars: true }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.businessId, { average: r._avg.stars ?? 0, count: r._count._all }]));
}

const REVIEW = {
  id: true,
  stars: true,
  body: true,
  answer: true,
  createdAt: true,
  // The country and the piece, never the buyer's name or the price.
  order: { select: { buyerCountry: true, itemName: true } },
} as const satisfies Prisma.MarketReviewSelect;
export type PublicReview = Prisma.MarketReviewGetPayload<{ select: typeof REVIEW }>;

export const shopReviews = (businessId: string, take = 30): Promise<PublicReview[]> =>
  db.marketReview.findMany({ where: { ...SEEN, businessId }, select: REVIEW, orderBy: { createdAt: "desc" }, take });

/** For the shop itself: with the order it is about. `brandId`: only of that one shop. */
export const ownReviews = (businessId: string, brandId?: string, take = 100) =>
  db.marketReview.findMany({ where: { businessId, ...(brandId ? { order: { is: { brandId } } } : {}) }, select: { ...REVIEW, orderId: true, hiddenAt: true }, orderBy: { createdAt: "desc" }, take });

/** Writes it, or changes it: whoever got their problem solved can say that too. */
export async function saveReview(buyer: MarketBuyer, orderId: string, stars: number, body: string): Promise<Outcome> {
  const o = await db.marketOrder.findFirst({
    where: { id: orderId, buyerId: buyer.id },
    include: { review: { select: { id: true } }, business: { select: { whatsappContactNumber: true, staffs: { where: { email: { equals: buyer.email, mode: "insensitive" } }, select: { id: true } } } } },
  });
  if (!o) return { error: "This order isn't here any more." };
  if (!mayReview(o)) return { error: "You can review this order when the piece has arrived." };
  if (o.business.staffs.length > 0 || o.business.whatsappContactNumber === buyer.phone) return { error: "This is your own shop, so you can't review it." };
  const said = { stars, body: body || null };
  await db.marketReview.upsert({ where: { orderId: o.id }, create: { ...said, orderId: o.id, businessId: o.businessId }, update: said });
  await tellShop(o, o.review ? "The buyer changed their review" : "The buyer left a review");
  return {};
}

export async function answerReview(businessId: string, orderId: string, answer: string): Promise<Outcome> {
  const review = await db.marketReview.findFirst({ where: { orderId, businessId }, include: { order: true } });
  if (!review) return { error: "There is no review for this order." };
  await db.marketReview.update({ where: { id: review.id }, data: { answer, answeredAt: new Date() } });
  await tellBuyer(review.order, "The shop answered your review");
  return {};
}

/** From anybody. The platform owner gets fixed words only; what a stranger typed is read on the page. */
export async function reportPiece(item: PublicItem, said: { reason: ReportReason; body: string | null; email: string | null }) {
  await db.marketReport.create({ data: { ...said, businessId: item.businessId, itemId: item.id, itemName: item.name, itemSku: item.sku } });
  await tellPlatformOwner({ title: "A piece was reported", body: `Something from ${item.business.name} on the marketplace.`, link: "/platform-admin/shops" });
}

/** A new WhatsApp number was never spoken on, so its check goes with the old one. For every place a shop changes it. */
export async function newContactNumber(businessId: string, whatsappContactNumber: string | null) {
  const had = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { whatsappContactNumber: true, marketChecks: true } });
  return { whatsappContactNumber, ...(had.whatsappContactNumber !== whatsappContactNumber && had.marketChecks.includes("CONTACT") ? { marketChecks: had.marketChecks.filter((c) => c !== "CONTACT") } : {}) };
}
