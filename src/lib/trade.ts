import "server-only";
import type { Prisma } from "@prisma/client";
import { unscopedDb } from "./db";
import type { SessionPayload } from "./auth";
import { askingPrice, asCurrency, dealerPrice, type Price } from "./currency";
import { canViewTradeRoom } from "./rbac";
import { publicCertificatesForItems, type PublicCertificate } from "./gemlabPublic";
import { GEM_DETAIL_SELECT } from "@/lib/gemDetails";

/**
 * The trade room: approved gem dealers browsing each other's stones. The
 * only authenticated feature that deliberately reads across businesses, so
 * every read of another business's stock lives in this file and follows
 * the same three rules:
 *
 *  - the viewer is checked here, not by the caller: right role AND their own
 *    business approved (Business.tradeApprovedAt), re-read on every request
 *    so withdrawing approval works at once;
 *  - an item is returned only if its owner chose TRADE or PUBLIC, it is in
 *    stock, and the owning business is active and approved too;
 *  - only the fields in STONE_SELECT leave the database. No cost, notes,
 *    branch, supplier, SKU-level sales history, and no retail price for an
 *    item that isn't public (see tradeQuote).
 */
const STONE_SELECT = {
  id: true, sku: true, name: true, category: true, gemstoneType: true, caratWeight: true, clarity: true, cut: true, certification: true, ...GEM_DETAIL_SELECT,
  metalType: true, metalPurity: true, images: true, onlineDescription: true, visibility: true, publicShowPrice: true, sellingPrice: true,
  tradePrice: true, priceCurrency: true, sellingPriceCurrency: true, tradePriceCurrency: true, businessId: true,
  business: { select: { name: true, whatsappContactNumber: true, currency: true } },
} satisfies Prisma.InventoryItemSelect;

type Row = Prisma.InventoryItemGetPayload<{ select: typeof STONE_SELECT }>;

export type TradeStone = Omit<Row, "sellingPrice" | "publicShowPrice" | "tradePrice" | "priceCurrency" | "sellingPriceCurrency" | "tradePriceCurrency" | "visibility" | "businessId"> & {
  /** null = price on request. */
  price: (Price & { kind: "trade" | "public" }) | null;
  certificates: PublicCertificate[];
};

/** The dealer price if there is one; otherwise the price the public already sees; otherwise nothing. */
function tradeQuote(row: Row): TradeStone["price"] {
  const book = asCurrency(row.business.currency);
  const dealer = dealerPrice(row, book);
  if (dealer) return { ...dealer, kind: "trade" };
  if (row.visibility === "PUBLIC" && row.publicShowPrice) return { ...askingPrice(row, book), kind: "public" };
  return null;
}

export type TradeAccess = "ok" | "role" | "not_approved";

export async function tradeAccess(session: SessionPayload): Promise<TradeAccess> {
  if (!canViewTradeRoom(session.roles)) return "role";
  const business = await unscopedDb.business.findUnique({ where: { id: session.businessId }, select: { active: true, tradeApprovedAt: true, practiceFilledAt: true } });
  return business?.active && business.tradeApprovedAt && !business.practiceFilledAt ? "ok" : "not_approved";
}

function visibleTo(session: SessionPayload): Prisma.InventoryItemWhereInput {
  return {
    visibility: { in: ["TRADE", "PUBLIC"] },
    marketBlockedNote: null,
    status: "IN_STOCK",
    quantity: { gt: 0 },
    businessId: { not: session.businessId },
    business: { active: true, tradeApprovedAt: { not: null }, practiceFilledAt: null },
  };
}

async function toStones(rows: Row[]): Promise<TradeStone[]> {
  const certificates = await publicCertificatesForItems(rows.map((r) => ({ id: r.id, businessId: r.businessId })));
  return rows.map((row) => {
    const price = tradeQuote(row);
    const { sellingPrice: _s, publicShowPrice: _p, tradePrice: _t, priceCurrency: _pc, sellingPriceCurrency: _sc, tradePriceCurrency: _tc, visibility: _v, businessId: _b, ...safe } = row;
    return { ...safe, price, certificates: certificates.get(row.id) ?? [] };
  });
}

export const TRADE_LIST_LIMIT = 120;

export async function listTradeStones(session: SessionPayload, q?: string): Promise<TradeStone[]> {
  if ((await tradeAccess(session)) !== "ok") return [];
  const text = q ? { contains: q, mode: "insensitive" as const } : null;
  const rows = await unscopedDb.inventoryItem.findMany({
    where: {
      AND: [visibleTo(session), text ? { OR: [{ name: text }, { gemstoneType: text }, { cut: text }, { color: text }, { origin: text }, { treatment: text }, { business: { name: text } }] } : {}],
    },
    select: STONE_SELECT,
    orderBy: { updatedAt: "desc" },
    take: TRADE_LIST_LIMIT,
  });
  return toStones(rows);
}

export async function getTradeStone(session: SessionPayload, id: string): Promise<TradeStone | null> {
  if ((await tradeAccess(session)) !== "ok") return null;
  const row = await unscopedDb.inventoryItem.findFirst({ where: { AND: [{ id }, visibleTo(session)] }, select: STONE_SELECT });
  return row ? (await toStones([row]))[0] : null;
}
