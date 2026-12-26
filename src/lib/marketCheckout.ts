import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import type { MarketCheckout, MarketOrder, Plan, Prisma } from "@prisma/client";
import { CheckoutProblem, deletePayPage, makePayPage, readPayPages, readStoreDetails, type PayPage, type StoreKey } from "./checkoutStore";
import { asCurrency, crossRate, isCurrencyCode, roundMoney } from "./currency";
import { unscopedDb as db } from "./db";
import { publishedRates } from "./exchangeRates";
import { buyerMay } from "./marketOrderRules";
import { tellBuyer, tellShop } from "./marketOrders";
import { payStage, shares, type PayPlan, type PayTerms, type PublicTerms } from "./marketPayRules";
import { isCheckedSeller } from "./marketTrustRules";
import { firstBusinessId } from "./platformAdmin";
import { payWayNames } from "./shopPolicies";
import { tellPlatformOwner } from "./tellOwner";
import { decryptToken, encryptToken } from "./tokenCrypto";

/**
 * The marketplace's own checkout. Buyers pay in the platform owner's Shopify
 * store; the owner pays each shop its share by bank afterwards and writes that
 * down here. Nothing in this file moves money: it makes payment pages, asks
 * Shopify whether they were paid, and keeps count of who is owed what.
 *
 * An order goes this way when the checkout is on at the moment the shop says
 * yes or names a price, and then keeps the percentages it was agreed with.
 *
 * Callers check who is asking: a buyer's functions take their buyerId, the
 * owner's pages requirePlatformSuperadmin().
 */
const MAIN = { id: "main" };
/** After this a new page is made, at that day's exchange rate. */
const PAGE_HOURS = 48;
const DAY = 24 * 60 * 60 * 1000;
export const CHECK_MINUTES = 5;
/** Shopify hands out at most this many at once without complaint. */
const AT_ONCE = 50;
const LINK = "/platform-admin/marketplace-money";

export const checkout = cache(() => db.marketCheckout.findUnique({ where: MAIN }));

const isConnected = (c: MarketCheckout | null): c is MarketCheckout & { storeDomain: string; clientId: string; clientSecretEnc: string; currency: string } => !!(c?.storeDomain && c.clientId && c.clientSecretEnc && c.currency);
/** Null when it was locked with another AUTH_SECRET: it then has to be typed again, which must stay possible. */
function unlock(stored: string): string | null {
  try {
    return decryptToken(stored);
  } catch {
    return null;
  }
}
function keyOf(c: MarketCheckout | null): StoreKey | null {
  const clientSecret = isConnected(c) ? unlock(c.clientSecretEnc) : null;
  return isConnected(c) && clientSecret ? { domain: c.storeDomain, clientId: c.clientId, clientSecret } : null;
}

/** What a sale costs a free shop, for the public pages. Null while buyers pay the shops themselves. */
export async function publicTerms(): Promise<PublicTerms | null> {
  // Asked for by visitors only: without this a page with nothing else of its own is made while building, where there is no database.
  await connection();
  const c = await checkout();
  return c?.on && isConnected(c) ? { commission: c.commission, cardRate: c.cardRate, payDays: c.payDays, newShopSales: c.newShopSales } : null;
}

/** How a buyer pays this shop: at our checkout, the same way for every shop, or as the shop says itself. */
export async function payingAt(shop: { payWays: string[] }) {
  const c = await checkout();
  return c?.on && isConnected(c) ? { ours: true, ways: c.payWays } : { ours: false, ways: shop.payWays };
}

/** How a shop can pay for a GemLog OS plan, in words. Null until the owner has said. */
export async function planPayWords(): Promise<string | null> {
  await connection(); // As in publicTerms.
  const names = payWayNames((await checkout())?.planPayWays ?? []);
  return names.length > 0 ? `You can pay by: ${names.join("; ")}.` : null;
}

/** The terms for this shop's next sale. Null = the buyer pays the shop itself. The owner's own shop pays nothing to itself. */
export async function termsFor(business: { id: string; plan: Plan }): Promise<(PayTerms & { own: boolean }) | null> {
  const c = await checkout();
  if (!c?.on || !isConnected(c)) return null;
  if (business.id === (await firstBusinessId())) return { commission: 0, cardRate: 0, own: true };
  return { commission: business.plan === "FREE" ? c.commission : c.commissionPaying, cardRate: c.cardRate, own: false };
}

/** Also why a shop isn't trusted yet: `checked` its owner, and `sales` finished of the `need`ed ones. */
export type ShopPlan = PayPlan & { checked: boolean; sales: number; need: number };

/** How soon each of these shops is paid. Sales count once per buyer, so nobody gets there by selling to one friend. */
export async function payPlans(ids: string[]): Promise<Map<string, ShopPlan>> {
  const some = { businessId: { in: [...new Set(ids)] }, throughUs: true, paidAt: { not: null }, refundedAt: null } satisfies Prisma.MarketOrderWhereInput;
  const [c, shops, sold, wrong] = await Promise.all([
    checkout(),
    db.business.findMany({ where: { id: some.businessId }, select: { id: true, marketChecks: true } }),
    db.marketOrder.findMany({ where: { ...some, status: "RECEIVED" }, distinct: ["businessId", "buyerId"], select: { businessId: true } }),
    db.marketOrder.findMany({ where: { ...some, problemAt: { not: null }, problemClosedAt: null }, distinct: ["businessId"], select: { businessId: true } }),
  ]);
  const need = c?.newShopSales ?? 3;
  return new Map(
    shops.map(({ id, marketChecks }) => {
      const checked = isCheckedSeller(marketChecks);
      const sales = sold.filter((o) => o.businessId === id).length;
      return [id, { checked, sales, need, days: c?.payDays ?? 3, trusted: checked && sales >= need && !wrong.some((o) => o.businessId === id) }];
    }),
  );
}

// --- The owner's settings ----------------------------------------------------

export async function connectStore(key: StoreKey): Promise<{ error?: string }> {
  try {
    const store = await readStoreDetails(key);
    if (!isCurrencyCode(store.currency)) return { error: `This store sells in ${store.currency}, which the marketplace doesn't know.` };
    const data = { storeDomain: key.domain, clientId: key.clientId, clientSecretEnc: encryptToken(key.clientSecret), storeName: store.name, currency: store.currency, connectedAt: new Date(), checkedAt: new Date(), problem: null };
    await db.marketCheckout.upsert({ where: MAIN, create: { ...MAIN, ...data }, update: data });
    return {};
  } catch (err) {
    if (err instanceof CheckoutProblem) return { error: err.message };
    throw err;
  }
}

/** The key of the store that is connected now, for changing only one of the three boxes. */
export const connectedKey = async () => keyOf(await db.marketCheckout.findUnique({ where: MAIN }));

// --- Paying ------------------------------------------------------------------

const NO_PAGE = { payDraftId: null, payUrl: null, payMadeAt: null, payAmount: null, payCurrency: null, payOrderName: null, payProblem: null };
const TROUBLE = "Our payment page can't be opened at the moment. Your piece stays kept for you; please try again in a few minutes.";

/** Shopify's payment page for an agreed order: the one there is, or a new one at today's rate. */
export async function payPageFor(buyerId: string, id: string): Promise<{ url: string } | { error: string }> {
  const mine = { id, buyerId, throughUs: true };
  const read = () => db.marketOrder.findFirst({ where: mine, include: { business: { select: { name: true } }, buyer: { select: { email: true } } } });
  let o = await read();
  if (o?.payDraftId && !o.paidAt) {
    await checkPayments([id]);
    o = await read();
  }
  if (!o || o.status !== "ACCEPTED") return { error: "This order has changed in the meantime. Look at it again below." };
  if (o.paidAt) return { error: "This order is paid already." };
  if (o.payOrderName) return { error: "You have placed the payment already. We are waiting for the money to arrive." };
  if (o.payUrl && o.payMadeAt && o.payMadeAt.getTime() > Date.now() - PAGE_HOURS * 60 * 60 * 1000) return { url: o.payUrl };

  const c = await db.marketCheckout.findUnique({ where: MAIN });
  const key = keyOf(c);
  const currency = asCurrency(c?.currency);
  const rates = await publishedRates();
  const rate = crossRate(asCurrency(o.currency), currency, rates?.perUsd ?? {});
  if (!key || !rate) {
    await setProblem(key ? `There is no exchange rate from ${o.currency} to ${currency}, so order ${o.number} can't be paid.` : "The checkout isn't connected, so a buyer couldn't pay.");
    return { error: TROUBLE };
  }
  const before = o.payDraftId;
  try {
    if (before && !(await deletePayPage(key, before))) return { error: "You have placed the payment already. We are waiting for the money to arrive." };
    const price = roundMoney(o.amount * rate, currency);
    const delivery = roundMoney((o.deliveryCost ?? 0) * rate, currency);
    const page = await makePayPage(key, { number: o.number, title: o.itemName, sku: o.itemSku, shop: o.business.name, email: o.buyer.email, currency, price, delivery });
    const { count } = await db.marketOrder.updateMany({ where: { ...mine, status: "ACCEPTED", paidAt: null, payDraftId: before }, data: { ...NO_PAGE, payDraftId: page.id, payUrl: page.url, payMadeAt: new Date(), payAmount: roundMoney(price + delivery, currency), payCurrency: currency } });
    if (count === 1) return { url: page.url };
    // Pressed twice, or cancelled meanwhile: only the page on the order may stay.
    await deletePayPage(key, page.id);
    const now = await read();
    return now?.status === "ACCEPTED" && now.payUrl ? { url: now.payUrl } : { error: "This order has changed in the meantime. Look at it again below." };
  } catch (err) {
    if (!(err instanceof CheckoutProblem)) throw err;
    await setProblem(err.message);
    return { error: TROUBLE };
  }
}

const giveBack = (o: { number: number; payOrderName: string | null }) => tellPlatformOwner({ title: "Give a buyer the money back", body: `Order ${o.number} is cancelled, but it was paid. Refund ${o.payOrderName ?? "it"} in Shopify.`, link: LINK });

/** After an order was cancelled: nobody should be able to pay for it any more, and money that has come goes back. */
export async function afterCancel(id: string) {
  const o = await db.marketOrder.findFirst({ where: { id, throughUs: true, payDraftId: { not: null } } });
  if (o?.paidAt) return o.refundedAt ? undefined : giveBack(o);
  const key = o && (await connectedKey());
  if (!key) return;
  try {
    await checkPayments([id]);
    if (await db.marketOrder.count({ where: { id, paidAt: null, payOrderName: null, payDraftId: o.payDraftId } })) {
      if (await deletePayPage(key, o.payDraftId!)) await db.marketOrder.updateMany({ where: { id, paidAt: null, payDraftId: o.payDraftId }, data: NO_PAGE });
    }
  } catch (err) {
    if (!(err instanceof CheckoutProblem)) throw err;
    await setProblem(err.message);
  }
}

// --- Following the money -----------------------------------------------------

async function setProblem(problem: string | null) {
  const { count } = await db.marketCheckout.updateMany({ where: { ...MAIN, ...(problem ? { problem: null } : {}) }, data: { problem, checkedAt: new Date() } });
  // Once, not every five minutes.
  if (problem && count === 1) await tellPlatformOwner({ title: "The marketplace checkout has a problem", body: problem, link: LINK });
}

/** Also a while after the shop was paid: the money can still go back to the buyer. */
const OPEN = { throughUs: true, payDraftId: { not: null }, refundedAt: null } as const satisfies Prisma.MarketOrderWhereInput;

/** Asks Shopify about these orders, or about every one whose money isn't settled yet. */
export async function checkPayments(ids?: string[]): Promise<{ looked: number }> {
  const key = await connectedKey();
  if (!key) return { looked: 0 };
  const orders = await db.marketOrder.findMany({ where: { ...OPEN, ...(ids ? { id: { in: ids } } : { payMadeAt: { gt: new Date(Date.now() - 150 * DAY) } }) }, orderBy: { payMadeAt: "desc" }, take: 1000 });
  try {
    for (let i = 0; i < orders.length; i += AT_ONCE) {
      const some = orders.slice(i, i + AT_ONCE);
      const pages = await readPayPages(key, some.map((o) => o.payDraftId!));
      for (const o of some) await settle(o, pages.get(o.payDraftId!) ?? null);
    }
    if (orders.length > 0) await setProblem(null);
  } catch (err) {
    if (!(err instanceof CheckoutProblem)) throw err;
    await setProblem(err.message);
  }
  return { looked: orders.length };
}

const event = (o: MarketOrder, body: string) => ({ orderId: o.id, businessId: o.businessId, author: "SELLER" as const, event: true, body });

async function settle(o: MarketOrder, page: PayPage | null) {
  const same = { id: o.id, payDraftId: o.payDraftId };
  const note = async (payProblem: string | null, payOrderName = o.payOrderName) => {
    if (payProblem !== o.payProblem || payOrderName !== o.payOrderName) await db.marketOrder.updateMany({ where: same, data: { payProblem, payOrderName } });
  };
  if (!page) {
    if (!o.paidAt) await db.marketOrder.updateMany({ where: { ...same, paidAt: null }, data: NO_PAGE });
    return;
  }
  const { order } = page;
  if (!order) return;
  if (order.test) return note("This was only a test payment, so no money has come.", order.name);

  const status = order.displayFinancialStatus;
  if (status === "REFUNDED" || (order.cancelledAt && o.paidAt)) {
    if (status !== "REFUNDED") return note(`Order ${order.name} is cancelled in Shopify, but the money hasn't been given back there.`);
    const { count } = await db.marketOrder.updateMany({ where: { ...same, refundedAt: null }, data: { refundedAt: new Date(), paidAt: o.paidAt ?? new Date(), payOrderName: order.name, payProblem: null } });
    if (count === 0) return;
    await db.marketOrderNote.create({ data: event(o, "The buyer got the money back") });
    await Promise.all([tellBuyer(o, "Your money is on its way back"), tellShop(o, "The buyer got the money back")]);
    if (o.shopPaidAt || o.bankAskedAt) await tellPlatformOwner({ title: "A shop has money that went back", body: `Order ${o.number}: the buyer got the money back, but ${o.shopPaidAt ? "the shop had been paid. Ask it to return its part" : "the bank was asked to pay the shop. Call the bank now"}.`, link: LINK });
    return;
  }
  if (!o.paidAt && (order.cancelledAt || status === "VOIDED" || status === "EXPIRED")) {
    await db.marketOrder.updateMany({ where: { ...same, paidAt: null }, data: NO_PAGE });
    return;
  }
  if (status === "AUTHORIZED") return note(`Shopify holds the money of ${order.name} but hasn't taken it. Open the order there and take the payment.`, order.name);
  if (status !== "PAID" && status !== "PARTIALLY_REFUNDED") return note(null, order.name); // a bank transfer on its way

  const partly = status === "PARTIALLY_REFUNDED" ? `Part of ${order.name} was given back in Shopify. Work out yourself what the shop still gets.` : null;
  if (o.paidAt) return note(partly, order.name);
  const total = order.totalPriceSet.shopMoney;
  if (o.payAmount === null || total.currencyCode !== o.payCurrency || Number(total.amount) < o.payAmount - 0.01) {
    return note(`${order.name} in Shopify is for ${total.amount} ${total.currencyCode}, not the ${o.payAmount} ${o.payCurrency} that was agreed. Look at it there.`, order.name);
  }
  const share = shares(o.payAmount, o, { commission: o.commissionRate ?? 0, cardRate: o.cardRate ?? 0 }, asCurrency(o.payCurrency));
  const { count } = await db.marketOrder.updateMany({ where: { ...same, paidAt: null }, data: { paidAt: new Date(), payOrderName: order.name, payProblem: partly, ...share } });
  if (count === 0) return;
  await db.marketOrderNote.create({ data: event(o, "The buyer's money has arrived at the marketplace") });
  // Looked up again: it may have been cancelled while the buyer was paying.
  if ((await db.marketOrder.count({ where: { id: o.id, status: "CANCELLED" } })) > 0) {
    return giveBack({ number: o.number, payOrderName: order.name });
  }
  await Promise.all([tellBuyer(o, "We have your money"), tellShop(o, "Paid: send it now")]);
}

// --- When something is wrong --------------------------------------------------

/** The buyer says so. Both sides read it on the order; the platform owner decides. */
export async function reportWrong(buyerId: string, id: string, text: string): Promise<{ error?: string }> {
  const o = await db.marketOrder.findFirst({ where: { id, buyerId } });
  if (!o || !buyerMay(o, "problem")) return { error: "This order has changed in the meantime. Look at it again below." };
  const { count } = await db.marketOrder.updateMany({ where: { id, buyerId, updatedAt: o.updatedAt, refundedAt: null }, data: { problemAt: new Date(), problemText: text, problemClosedAt: null } });
  if (count === 0) return { error: "This order has changed in the meantime. Look at it again below." };
  await db.marketOrderNote.create({ data: { ...event(o, `Something is wrong, says the buyer: ${text}`), author: "BUYER" } });
  await Promise.all([tellShop(o, "The buyer says something is wrong"), tellPlatformOwner({ title: "A buyer says something is wrong", body: `Order ${o.number}. ${o.shopPaidAt ? "The shop has its money already" : o.bankAskedAt ? "The bank has been asked to pay the shop: call it now if it must stop" : "The shop's money is held until you decide"}.`, link: LINK })]);
  return {};
}

/** The owner has settled it, and the shop can be paid. (Giving the money back is done in Shopify.) */
export async function settleWrong(id: string) {
  const o = await db.marketOrder.findFirst({ where: { id, problemAt: { not: null }, problemClosedAt: null } });
  if (!o) return;
  await db.marketOrder.updateMany({ where: { id, problemClosedAt: null }, data: { problemClosedAt: new Date() } });
  await db.marketOrderNote.create({ data: event(o, "GemLog Marketplace has settled it") });
  await Promise.all([tellShop(o, o.shopPaidAt ? "It is settled" : "It is settled, and your money goes on"), tellBuyer(o, "It is settled")]);
}

// --- Paying the shops --------------------------------------------------------

/** Orders whose money the owner still has to do something with, the ones to do now first. The owner's own shop is never paid out. */
export async function unsettledMoney() {
  const own = await firstBusinessId();
  const orders = await moneyOrders({ refundedAt: null, AND: { OR: [{ shopPaidAt: null }, { problemAt: { not: null }, problemClosedAt: null }] } }, 1000);
  const by = (stage: ReturnType<typeof payStage>) => orders.filter((o) => payStage(o, o.plan) === stage && (stage === "refund" || o.businessId !== own));
  return { refund: by("refund"), held: by("held"), due: by("due"), asked: by("asked"), waiting: by("waiting"), problems: orders.filter((o) => o.payProblem) };
}

export async function moneyOrders(where: Prisma.MarketOrderWhereInput, take: number) {
  const orders = await db.marketOrder.findMany({
    where: { throughUs: true, OR: [{ paidAt: { not: null } }, { payProblem: { not: null } }], ...where },
    include: { business: { select: { name: true, whatsappContactNumber: true, marketPayoutEnc: true, marketPayoutOkAt: true } } },
    orderBy: { paidAt: "asc" },
    take,
  });
  const plans = await payPlans(orders.map((o) => o.businessId));
  return orders.map((o) => ({ ...o, plan: plans.get(o.businessId)! }));
}
export type MoneyOrder = Awaited<ReturnType<typeof moneyOrders>>[number];
