import "server-only";
import { Prisma, type ShopifyOrder, type ShopifySalesLink } from "@prisma/client";
import type { SessionPayload } from "./auth";
import { ask, CheckoutProblem, readStoreDetails, StoreDenied, type StoreKey } from "./checkoutStore";
import { isCurrencyCode } from "./currency";
import { unscopedDb } from "./db";
import { canConnectShopify, canRecordSale, isCompanyWide } from "./rbac";
import { paidState, pieceFinder, readOrder, type OrderLine, type RawOrder, type StockPiece } from "./shopifyOrderRules";
import { tellAcross } from "./tellOwner";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { canOpen } from "./tools";
import { ACCESS, accessNow } from "./upgradeRules";

/**
 * Orders from a business's own Shopify store come here to wait for their
 * invoice: somebody looks and presses "Add to Sales". Nothing gets into the
 * books by itself, and nothing is ever written to the store.
 */

export const NEEDS = ["read_orders", "read_products"];
/** Shopify lets an app look back this far. */
export const DAYS_BACK = 60;
const STUCK_AFTER = 5 * 60_000;
/** Shopify's search is a little behind its orders, so the last minutes are read again. */
const OVERLAP = 5 * 60_000;
const PAGES = 20;

// --- Who may see them ----------------------------------------------------------

/** The orders belong to one branch: its own staff see them, and whoever works for all branches. */
export const maySeeOrders = (session: SessionPayload, link: Pick<ShopifySalesLink, "branchId"> | null) =>
  canRecordSale(session.roles) && (isCompanyWide(session.roles) || (link !== null && link.branchId === session.branchId));

export const linkOf = (businessId: string) => unscopedDb.shopifySalesLink.findUnique({ where: { businessId } });

/** Not in Sales, not put aside, and not cancelled or returned. */
export const waitingOrders = (businessId: string) => ({ businessId, saleId: null, dismissedAt: null, cancelledAt: null }) satisfies Prisma.ShopifyOrderWhereInput;

/** For the menu. Null = no entry: another branch's orders, or no store and nobody here who could connect one. */
export async function shopifyMenu(session: SessionPayload): Promise<{ waiting: number } | null> {
  const link = await linkOf(session.businessId);
  if (link) return maySeeOrders(session, link) ? { waiting: await unscopedDb.shopifyOrder.count({ where: waitingOrders(session.businessId) }) } : null;
  if (!canConnectShopify(session.roles)) return null;
  const used = (await unscopedDb.shopifyShelf.count({ where: { businessId: session.businessId } })) + (await unscopedDb.shopifyOrder.count({ where: { businessId: session.businessId } }));
  return used > 0 ? { waiting: 0 } : null;
}

export const linesOf = (order: Pick<ShopifyOrder, "lines">) => order.lines as unknown as OrderLine[];

/** Which piece of the stock list each line of these orders is. */
export async function finderFor(businessId: string, orders: Pick<ShopifyOrder, "lines">[]) {
  const lines = orders.flatMap(linesOf);
  const products = [...new Set(lines.flatMap((l) => (l.productId ? [l.productId, `gid://shopify/Product/${l.productId}`] : [])))];
  const skus = [...new Set(lines.flatMap((l) => (l.sku ? [l.sku] : [])))];
  const PIECE = { id: true, sku: true, branchId: true, brandId: true, status: true, quantity: true } as const;
  const [stones, items] = await Promise.all([
    products.length > 0 ? unscopedDb.shopifyStone.findMany({ where: { businessId, productId: { in: products } }, select: { productId: true, variantId: true, item: { select: PIECE } } }) : [],
    skus.length > 0 ? unscopedDb.inventoryItem.findMany({ where: { businessId, sku: { in: skus, mode: "insensitive" } }, select: PIECE }) : [],
  ]);
  return pieceFinder(stones, items as StockPiece[]);
}

// --- The key -------------------------------------------------------------------

const keyOf = (link: Pick<ShopifySalesLink, "domain" | "clientId" | "clientSecretEnc">): StoreKey => ({ domain: link.domain, clientId: link.clientId, clientSecret: decryptToken(link.clientSecretEnc) });

/** The key that is saved, for changing only one of the boxes. */
export async function savedKey(businessId: string): Promise<StoreKey | null> {
  const link = await linkOf(businessId);
  if (!link) return null;
  try {
    return keyOf(link);
  } catch {
    return null;
  }
}

export async function connectOrders(businessId: string, key: StoreKey, { branchId, startAt }: { branchId: string; startAt: Date }): Promise<{ error?: string }> {
  try {
    const store = await readStoreDetails(key, NEEDS);
    if (!isCurrencyCode(store.currency)) return { error: `This store sells in ${store.currency}, which can't be used for invoices here yet.` };
    // Asked for once now, so that a missing permission is said at the form and not later.
    const { noBuyers } = await readPage(key, { startAt, from: new Date(), after: null, noBuyers: false });
    const before = await linkOf(businessId);
    const data = { branchId, domain: key.domain, clientId: key.clientId, clientSecretEnc: encryptToken(key.clientSecret), storeName: store.name || key.domain, currency: store.currency, startAt, noBuyers, readTo: null, problem: null, runningSince: null };
    await unscopedDb.shopifySalesLink.upsert({ where: { businessId }, create: { businessId, ...data }, update: data });
    // Orders nobody has dealt with are no longer asked about when they are from before the first day, or from another store.
    const otherStore = before !== null && before.domain !== key.domain;
    await unscopedDb.shopifyOrder.deleteMany({ where: { businessId, saleId: null, dismissedAt: null, ...(otherStore ? {} : { orderedAt: { lt: startAt } }) } });
    return {};
  } catch (err) {
    if (err instanceof CheckoutProblem) return { error: err.message };
    throw err;
  }
}

/** The key goes, and the orders nobody has dealt with. Those with an invoice or put aside stay, so that they never come in a second time. */
export async function disconnectOrders(businessId: string) {
  await unscopedDb.$transaction([
    unscopedDb.shopifySalesLink.deleteMany({ where: { businessId } }),
    unscopedDb.shopifyOrder.deleteMany({ where: { businessId, saleId: null, dismissedAt: null } }),
  ]);
}

// --- Reading -------------------------------------------------------------------

const MONEY = "{ shopMoney { amount currencyCode } }";
const BUYER = "phone shippingAddress { name phone } billingAddress { name phone }";
const query = (withBuyer: boolean) => `query($q: String!, $after: String) {
  orders(first: 25, after: $after, sortKey: UPDATED_AT, query: $q) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt updatedAt cancelledAt test tags taxesIncluded paymentGatewayNames note
      customAttributes { key value }
      currentTotalPriceSet ${MONEY} currentSubtotalPriceSet ${MONEY} currentShippingPriceSet ${MONEY} currentTotalTaxSet ${MONEY} totalReceivedSet ${MONEY} totalRefundedSet ${MONEY}
      ${withBuyer ? BUYER : ""}
      lineItems(first: 50) { nodes { title variantTitle sku currentQuantity originalUnitPriceSet ${MONEY} discountedUnitPriceAfterAllDiscountsSet ${MONEY} customAttributes { key value } product { id } variant { id } } }
    }
  }
}`;
type Page = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: RawOrder[] } };

/** One page of orders. Tries with the buyers' names first, unless they were refused before. */
async function readPage(key: StoreKey, { startAt, from, after, noBuyers }: { startAt: Date; from: Date; after: string | null; noBuyers: boolean }): Promise<{ page: Page["orders"]; noBuyers: boolean }> {
  const variables = { q: `created_at:>='${startAt.toISOString()}' updated_at:>='${from.toISOString()}'`, after };
  if (!noBuyers) {
    try {
      return { page: (await ask<Page>(key, query(true), variables)).orders, noBuyers: false };
    } catch (err) {
      if (!(err instanceof StoreDenied)) throw err;
    }
  }
  try {
    return { page: (await ask<Page>(key, query(false), variables)).orders, noBuyers: true };
  } catch (err) {
    if (err instanceof StoreDenied) throw new CheckoutProblem("Shopify doesn't let this app read orders yet. In the app's settings in Shopify, open Access requests and ask for protected customer data; Shopify allows it at once. Then try again.");
    throw err;
  }
}

/** Brings in what is new or changed in one store. */
export async function readStore(businessId: string, { byHand = false } = {}): Promise<{ ok: true; added: number } | { ok: false; problem: string }> {
  const now = new Date();
  const claimed = await unscopedDb.shopifySalesLink.updateMany({ where: { businessId, OR: [{ runningSince: null }, { runningSince: { lt: new Date(now.getTime() - STUCK_AFTER) } }] }, data: { runningSince: now } });
  if (claimed.count === 0) return { ok: false, problem: "It is being checked at this moment. Look again in a minute." };
  const link = await unscopedDb.shopifySalesLink.findUniqueOrThrow({ where: { businessId } });
  const finish = (data: Prisma.ShopifySalesLinkUpdateManyMutationInput) => unscopedDb.shopifySalesLink.updateMany({ where: { businessId, runningSince: now }, data: { ...data, checkedAt: now, runningSince: null } });
  try {
    const key = keyOf(link);
    // Refused names are asked for again when somebody presses: the owner may have allowed them since.
    let noBuyers = link.noBuyers && !byHand;
    let readTo = link.readTo ?? link.startAt;
    const from = new Date(Math.max(readTo.getTime() - OVERLAP, link.startAt.getTime()));
    let after: string | null = null;
    const fresh: ShopifyOrder[] = [];
    for (let n = 0; n < PAGES; n++) {
      const read = await readPage(key, { startAt: link.startAt, from, after, noBuyers });
      noBuyers = read.noBuyers;
      for (const raw of read.page.nodes) {
        const made = await save(link, raw);
        if (made) fresh.push(made);
        const changed = new Date(raw.updatedAt);
        if (changed > readTo) readTo = changed;
      }
      after = read.page.pageInfo.endCursor;
      if (!read.page.pageInfo.hasNextPage || !after) break;
    }
    await finish({ readTo, noBuyers, problem: null });
    if (link.readTo) await tell(link, fresh);
    return { ok: true, added: fresh.length };
  } catch (err) {
    const problem = err instanceof CheckoutProblem ? err.message : "Something went wrong on our side. We try again in a few minutes.";
    if (!(err instanceof CheckoutProblem)) console.error(`Shopify orders of ${businessId} failed`, err);
    await finish({ problem });
    return { ok: false, problem };
  }
}

/** The order as it is now. Gives it back when it is new and waits for an invoice. */
async function save(link: ShopifySalesLink, raw: RawOrder): Promise<ShopifyOrder | null> {
  const order = readOrder(raw);
  if (!order || order.orderedAt < link.startAt) return null;
  const { businessId } = link;
  const where = { businessId_shopifyId: { businessId, shopifyId: order.shopifyId } };
  const had = await unscopedDb.shopifyOrder.findUnique({ where, select: { id: true } });
  const lines = order.lines as unknown as Prisma.InputJsonValue;
  if (had) {
    // A name that Shopify no longer gives stays.
    await unscopedDb.shopifyOrder.update({ where: { id: had.id }, data: { ...order, lines, buyerName: order.buyerName ?? undefined, buyerPhone: order.buyerPhone ?? undefined } });
    return null;
  }
  if (order.cancelledAt) return null;
  return unscopedDb.shopifyOrder.create({ data: { ...order, lines, businessId } });
}

/** Once for all that came in together, and only for what is paid: an unpaid one may never be. */
async function tell(link: ShopifySalesLink, fresh: ShopifyOrder[]) {
  const paid = fresh.filter((o) => paidState(o) !== "UNPAID");
  if (paid.length === 0) return;
  const staff = await unscopedDb.staff.findMany({
    where: { businessId: link.businessId, active: true, shopBrandId: null, OR: [{ role: { in: ["OWNER", "ADMIN"] } }, { role: { in: ["MANAGER", "SALES"] }, branchId: link.branchId }] },
    select: { id: true },
  });
  await tellAcross(
    staff.map((s) => s.id),
    { title: paid.length === 1 ? `New Shopify order ${paid[0]!.name}` : `${paid.length} new Shopify orders`, body: "Look at it and add it to Sales.", link: "/shopify-orders" },
  );
}

/** Every connected store, one after the other. */
export async function readAllStores(): Promise<{ stores: number; failed: number }> {
  const links = await unscopedDb.shopifySalesLink.findMany({
    where: { business: { active: true, practiceFilledAt: null } },
    select: { businessId: true, business: { select: ACCESS } },
    orderBy: { checkedAt: { sort: "asc", nulls: "first" } },
  });
  const open = links.filter((l) => canOpen(accessNow(l.business).tools, "/shopify-orders"));
  let failed = 0;
  for (const l of open) if (!(await readStore(l.businessId)).ok) failed++;
  return { stores: open.length, failed };
}

// --- The invoice ---------------------------------------------------------------

/** An order whose invoice can be written by this person now. */
export async function orderToSell(session: SessionPayload, id: string): Promise<ShopifyOrder | null> {
  if (!maySeeOrders(session, await linkOf(session.businessId))) return null;
  const order = await unscopedDb.shopifyOrder.findFirst({ where: { ...waitingOrders(session.businessId), id } });
  return order && isCurrencyCode(order.currency) ? order : null;
}
