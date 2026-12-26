import "server-only";
import { Prisma, type MarketBuyer, type MarketOrder, type MarketParty } from "@prisma/client";
import { BRAND_FACE, brandShopName } from "./brandShops";
import { formatMoney } from "./utils";
import { asCurrency } from "./currency";
import { unscopedDb } from "./db";
import { emailConfigured, sendEmail } from "./email";
import { marketUrl } from "./externalApp";
import { ANSWER_DAYS, MOST_NOTES, MOST_OPEN, TRIES_PER_PIECE, buyerMay, isOver, mayWrite, sellerMay, type BuyerMove, type SellerMove } from "./marketOrderRules";
import { PROMISED, settlePiece } from "./marketStock";
import { letteringWords } from "./nameNecklace";
import { canManageInventory, canPublishItems } from "./rbac";
import type { PublicItem } from "./storefront";
import { tellAcross } from "./tellOwner";
import { canOpen } from "./tools";

/**
 * Orders and offers on the marketplace. A buyer asks, the shop answers, and
 * the buyer pays: the shop directly, or the marketplace's own checkout when it
 * is switched on (marketCheckout.ts).
 *
 * Both sides work on the same row, so this uses the unscoped client, and every
 * query names the side it is for: the shop's with its businessId (from its
 * session), the buyer's with their buyerId (from theirs). What each may do is
 * in marketOrderRules.ts. Every change checks the status again as it is saved,
 * so two people pressing at once can't both succeed.
 */
const db = unscopedDb;
type Tx = Prisma.TransactionClient;
type Outcome = { error?: string };

export class Refused extends Error {}
const LATE = "This order has changed in the meantime. Look at it again below.";
const INVOICED = "The invoice for this order is written already. The shop has to delete that sale first.";
const GONE = "This piece isn't free any more: it is sold, or kept for somebody else.";

const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
const money = (o: { amount: number; currency: string }, amount = o.amount) => formatMoney(amount, asCurrency(o.currency));
const withDelivery = (o: { currency: string; amount: number }, delivery: number) => (delivery > 0 ? `${money(o)} plus ${money(o, delivery)} for delivery` : `${money(o)}, delivery included`);

const event = (tx: Tx, o: { id: string; businessId: string }, author: MarketParty, body: string) => tx.marketOrderNote.create({ data: { orderId: o.id, businessId: o.businessId, author, event: true, body } });

async function attempt(work: () => Promise<unknown>): Promise<Outcome> {
  try {
    await work();
    return {};
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
}

/** Saves a change only if the order still stands where it stood when it was read. */
async function change(tx: Tx, o: MarketOrder, data: Prisma.MarketOrderUncheckedUpdateManyInput) {
  const { count } = await tx.marketOrder.updateMany({ where: { id: o.id, status: o.status, amount: o.amount, paidAt: o.paidAt, buyerSaysPaidAt: o.buyerSaysPaidAt, saleId: o.saleId }, data });
  if (count !== 1) throw new Refused(LATE);
}

// --- The piece ---------------------------------------------------------------

/** Is one still free for this buyer? Locks the piece, so of two agreements at the same moment only one finds the last. */
async function claimPiece(tx: Tx, o: MarketOrder) {
  if (!o.itemId) throw new Refused(GONE);
  await tx.$queryRaw`SELECT "id" FROM "InventoryItem" WHERE "id" = ${o.itemId} FOR UPDATE`;
  const item = await tx.inventoryItem.findFirst({ where: { id: o.itemId, businessId: o.businessId, status: "IN_STOCK", quantity: { gt: 0 }, marketBlockedNote: null }, select: { quantity: true } });
  if (!item || (await tx.marketOrder.count({ where: { itemId: o.itemId, ...PROMISED } })) >= item.quantity) throw new Refused(GONE);
}

/**
 * A shop that writes invoices takes the piece out of stock with the invoice
 * (sales/actions.ts), so its books and its stock say the same. A free shop has
 * none: the piece leaves when it is sent.
 */
export const writesInvoices = (tools: readonly string[]) => canOpen(tools, "/sales");

async function takeOut(tx: Tx, o: MarketOrder) {
  if (!o.itemId) return;
  const mine = { id: o.itemId, businessId: o.businessId, status: { in: ["RESERVED", "IN_STOCK"] as ("RESERVED" | "IN_STOCK")[] } };
  const { count } = await tx.inventoryItem.updateMany({ where: { ...mine, quantity: { gt: 1 } }, data: { quantity: { decrement: 1 } } });
  if (count === 0) await tx.inventoryItem.updateMany({ where: mine, data: { status: "SOLD", quantity: 0 } });
}

// --- Telling people ----------------------------------------------------------

/** The bell, the phone, and e-mail if it is set up, for everybody who may answer. E-mails carry fixed words and a link only, nothing a stranger typed. */
export async function tellShop(o: MarketOrder, title: string) {
  const staff = await db.staff.findMany({ where: { businessId: o.businessId, active: true }, select: { id: true, email: true, role: true, additionalRoles: true, shopBrandId: true } });
  const who = staff.filter((s) => (s.role === "SHOPKEEPER" ? o.brandId !== null && s.shopBrandId === o.brandId : canPublishItems([s.role, ...s.additionalRoles]) && canManageInventory([s.role, ...s.additionalRoles])));
  const link = `/market-orders/${o.id}`;
  await tellAcross(who.map((s) => s.id), { title, body: `Order ${o.number}: ${o.itemName}${o.lettering ? `, with ${letteringWords(o.lettering, o.letteringDesign)}` : ""}, ${money(o)}`, link });
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (base) await Promise.all(who.map((s) => mail(s.email, o.number, title, new URL(link, base).toString())));
}

export async function tellBuyer(o: MarketOrder, title: string) {
  const base = marketUrl();
  const buyer = base && emailConfigured() ? await db.marketBuyer.findUnique({ where: { id: o.buyerId }, select: { email: true } }) : null;
  if (base && buyer) await mail(buyer.email, o.number, title, new URL(`/my-orders/${o.id}`, base).toString());
}

async function mail(to: string, number: number, title: string, url: string) {
  if (!emailConfigured()) return;
  await sendEmail({ to, subject: `GemLog Marketplace, order ${number}: ${title}`, html: `<p>Hello,</p><p>${title}. Everything about order ${number} is here:</p><p><a href="${url}">${url}</a></p>` }).catch((err) => console.error(`Order ${number}: e-mail failed`, err));
}

// --- Asking ------------------------------------------------------------------

export type Delivery = { name: string; phone: string; country: string; address: string };

/** Still going on between this buyer and this piece, if anything is. */
export const openOrderFor = (buyerId: string, itemId: string) =>
  db.marketOrder.findFirst({ where: { buyerId, itemId, OR: [{ status: { in: ["ASKED", "COUNTERED"] }, answerBy: { gt: new Date() } }, { status: "ACCEPTED" }] }, orderBy: { createdAt: "desc" } });

/**
 * An order at the full price (`offer` null) or an offer. `who` is the signed-in
 * buyer, or a new one, saved together with their first order or not at all.
 */
export async function placeOrder(item: PublicItem, offer: number | null, delivery: Delivery, words: string, who: MarketBuyer | { email: string; passwordHash: string }, lettering: { text: string; design: number | null } | null = null): Promise<{ order: MarketOrder } | { error: string }> {
  const amount = offer ?? item.price?.amount;
  if (amount === undefined) return { error: "This piece has no price shown. Make an offer instead." };
  try {
    const order = await db.$transaction(async (tx) => {
      let buyerId: string;
      if ("id" in who) {
        buyerId = who.id;
        // One at a time per buyer, so the limits below hold for two quick taps too.
        await tx.$queryRaw`SELECT "id" FROM "MarketBuyer" WHERE "id" = ${buyerId} FOR UPDATE`;
        const now = new Date();
        const theirs = await tx.marketOrder.findMany({ where: { buyerId, OR: [{ itemId: item.id }, { status: { in: ["ASKED", "COUNTERED", "ACCEPTED"] } }] } });
        const forThis = theirs.filter((o) => o.itemId === item.id);
        if (forThis.some((o) => !isOver(o, now) && o.status !== "SENT")) throw new Refused("You have asked for this piece already. You'll find it under My orders.");
        if (forThis.filter((o) => o.isOffer).length >= TRIES_PER_PIECE && offer !== null) throw new Refused(`You have made ${TRIES_PER_PIECE} offers for this piece already. Write to the shop on WhatsApp instead.`);
        if (theirs.filter((o) => !isOver(o, now)).length >= MOST_OPEN) throw new Refused(`You have ${MOST_OPEN} orders open. Finish or cancel one first.`);
        await tx.marketBuyer.update({ where: { id: buyerId }, data: delivery });
      } else {
        buyerId = (await tx.marketBuyer.create({ data: { ...who, ...delivery } })).id;
      }
      const made = await tx.marketOrder.create({
        data: {
          businessId: item.businessId,
          brandId: item.shop.brandId,
          buyerId,
          itemId: item.id,
          isOffer: offer !== null,
          itemName: item.name,
          itemSku: item.sku,
          itemImage: item.images[0] ?? null,
          lettering: lettering?.text,
          letteringDesign: lettering?.design,
          askingPrice: item.price?.amount ?? null,
          amount,
          currency: item.price?.currency ?? item.currency,
          returnDays: item.business.returnDays,
          returnShopPays: item.business.returnShopPays,
          returnNote: item.business.returnNote,
          deliveryPolicy: item.business.deliveryPolicy,
          shopTerms: item.business.shopTerms,
          buyerName: delivery.name,
          buyerPhone: delivery.phone,
          buyerCountry: delivery.country,
          buyerAddress: delivery.address,
          answerBy: inDays(ANSWER_DAYS),
        },
      });
      await event(tx, made, "BUYER", offer !== null ? `Offered ${money(made)}` : `Ordered it for ${money(made)}`);
      if (words) await tx.marketOrderNote.create({ data: { orderId: made.id, businessId: made.businessId, author: "BUYER", body: words } });
      return made;
    });
    return { order };
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
}

// --- Reading -----------------------------------------------------------------

const WITH_NOTES = { notes: { orderBy: { createdAt: "asc" } }, review: true } as const satisfies Prisma.MarketOrderInclude;

/** The brand's shop it was ordered in, if it was. */
const IN_BRAND = { brand: { select: BRAND_FACE } } as const;

/** `brandId`: only when it was ordered in that one shop; undefined = in any of the business's. */
export const shopOrder = (businessId: string, id: string, brandId?: string) => db.marketOrder.findFirst({ where: { id, businessId, brandId }, include: { ...WITH_NOTES, ...IN_BRAND } });
/** `brandId`: only one shop's; null = the business's own. */
export const shopOrders = (businessId: string, take: number, brandId?: string | null) => db.marketOrder.findMany({ where: { businessId, brandId }, include: IN_BRAND, orderBy: { createdAt: "desc" }, take });
/** What waits for the shop's own answer or next step. */
export const shopOrdersWaiting = (businessId: string, brandId?: string | null) =>
  db.marketOrder.count({ where: { businessId, brandId, OR: [{ status: "ASKED", answerBy: { gt: new Date() } }, { status: "ACCEPTED", OR: [{ paidAt: { not: null } }, { buyerSaysPaidAt: { not: null } }] }] } });

const SHOP = { business: { select: { name: true, slug: true, logoUrl: true, whatsappContactNumber: true } }, ...IN_BRAND } as const;
/** The shop's name on an order, also after that shop was closed. */
export const orderShopName = (o: { brand: { name: string; marketName: string | null } | null; business: { name: string } }) => (o.brand ? brandShopName(o.brand) : o.business.name);
export const buyerOrder = (buyerId: string, id: string) => db.marketOrder.findFirst({ where: { id, buyerId }, include: { ...WITH_NOTES, ...SHOP } });
export const buyerOrders = (buyerId: string) => db.marketOrder.findMany({ where: { buyerId }, include: SHOP, orderBy: { createdAt: "desc" }, take: 200 });

// --- The shop's moves --------------------------------------------------------

/** How the buyer will pay, settled when the shop answers. */
export type PayWay = { payInfo: string } | { commissionRate: number; cardRate: number };
const onOrder = (way: PayWay) => ("payInfo" in way ? { payInfo: way.payInfo, throughUs: false } : { payInfo: null, throughUs: true, commissionRate: way.commissionRate, cardRate: way.cardRate });
const onShop = (way: PayWay) => ("payInfo" in way ? { marketPayInfo: way.payInfo } : {});

export type SellerInput =
  | { move: "accept"; deliveryCost: number; way: PayWay }
  | { move: "counter"; amount: number; deliveryCost: number; way: PayWay }
  | { move: "decline" | "cancel"; reason: string }
  | { move: "sent"; how: string }
  | { move: "paid" };

export async function sellerMove(businessId: string, tools: readonly string[], id: string, input: SellerInput): Promise<Outcome> {
  const o = await db.marketOrder.findFirst({ where: { id, businessId } });
  if (!o || !sellerMay(o, input.move as SellerMove)) return { error: LATE };
  let told = "";
  const done = await attempt(() =>
    db.$transaction(async (tx) => {
      const now = new Date();
      switch (input.move) {
        case "accept":
          await claimPiece(tx, o);
          await change(tx, o, { status: "ACCEPTED", acceptedAt: now, deliveryCost: input.deliveryCost, ...onOrder(input.way) });
          await settlePiece(tx, o.itemId!);
          await tx.business.update({ where: { id: businessId }, data: onShop(input.way) });
          await event(tx, o, "SELLER", `Agreed: ${withDelivery(o, input.deliveryCost)}`);
          told = "The shop said yes";
          break;
        case "counter": {
          const next = { ...o, amount: input.amount };
          await change(tx, o, { status: "COUNTERED", amount: input.amount, deliveryCost: input.deliveryCost, ...onOrder(input.way), answerBy: inDays(ANSWER_DAYS) });
          await tx.business.update({ where: { id: businessId }, data: onShop(input.way) });
          await event(tx, o, "SELLER", `Named a price: ${withDelivery(next, input.deliveryCost)}`);
          told = "The shop named a price";
          break;
        }
        case "decline":
        case "cancel":
          if (o.saleId) throw new Refused(INVOICED);
          await change(tx, o, { status: input.move === "decline" ? "DECLINED" : "CANCELLED" });
          if (o.status === "ACCEPTED" && o.itemId) await settlePiece(tx, o.itemId);
          await event(tx, o, "SELLER", [input.move === "decline" ? "Said no" : "Cancelled the order", input.reason].filter(Boolean).join(": "));
          told = input.move === "decline" ? "The shop said no" : "The shop cancelled the order";
          break;
        case "paid":
          await change(tx, o, { paidAt: now });
          await event(tx, o, "SELLER", "The money has arrived");
          told = "The shop has your money";
          break;
        case "sent": {
          const leavesNow = !writesInvoices(tools) && !o.stockTakenAt;
          await change(tx, o, { status: "SENT", sentAt: now, sentHow: input.how || null, ...(leavesNow ? { stockTakenAt: now } : {}) });
          if (leavesNow) await takeOut(tx, o);
          await event(tx, o, "SELLER", ["Sent it", input.how].filter(Boolean).join(": "));
          told = "Your piece is on its way";
          break;
        }
      }
    }),
  );
  if (!done.error) await tellBuyer(o, told);
  return done;
}

// --- The buyer's moves -------------------------------------------------------

export async function buyerMove(buyerId: string, id: string, move: Exclude<BuyerMove, "pay" | "problem">): Promise<Outcome> {
  const o = await db.marketOrder.findFirst({ where: { id, buyerId } });
  if (!o || !buyerMay(o, move)) return { error: LATE };
  let told = "";
  const done = await attempt(() =>
    db.$transaction(async (tx) => {
      const now = new Date();
      switch (move) {
        case "agree":
          await claimPiece(tx, o);
          await change(tx, o, { status: "ACCEPTED", acceptedAt: now });
          await settlePiece(tx, o.itemId!);
          await event(tx, o, "BUYER", `Agreed: ${withDelivery(o, o.deliveryCost ?? 0)}`);
          told = "The buyer agreed to your price";
          break;
        case "cancel":
          if (o.saleId) throw new Refused(INVOICED);
          await change(tx, o, { status: "CANCELLED" });
          if (o.status === "ACCEPTED" && o.itemId) await settlePiece(tx, o.itemId);
          await event(tx, o, "BUYER", o.status === "COUNTERED" ? "Didn't take the price" : "Cancelled it");
          told = o.status === "COUNTERED" ? "The buyer didn't take your price" : "The buyer cancelled";
          break;
        case "says-paid":
          await change(tx, o, { buyerSaysPaidAt: now });
          await event(tx, o, "BUYER", "Says the money has been sent");
          told = "The buyer says they have paid";
          break;
        case "arrived":
          await change(tx, o, { status: "RECEIVED", receivedAt: now });
          await event(tx, o, "BUYER", "It has arrived");
          told = "The buyer has the piece";
          break;
      }
    }),
  );
  if (!done.error) await tellShop(o, told);
  return done;
}

/** Their own words, to the other side. */
export async function writeNote(side: { businessId: string } | { buyerId: string }, id: string, body: string): Promise<Outcome> {
  const author = "buyerId" in side ? "BUYER" : "SELLER";
  const o = await db.marketOrder.findFirst({ where: { id, ...side }, include: { _count: { select: { notes: { where: { author, event: false } } } } } });
  if (!o || !mayWrite(o)) return { error: LATE };
  if (o._count.notes >= MOST_NOTES) return { error: "That's a lot of messages for one order. Please go on by WhatsApp." };
  await db.marketOrderNote.create({ data: { orderId: o.id, businessId: o.businessId, author, body } });
  await (author === "BUYER" ? tellShop(o, "The buyer wrote to you") : tellBuyer(o, "The shop wrote to you"));
  return {};
}
