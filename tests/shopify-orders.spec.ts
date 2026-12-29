import http from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { callAction, recordServerActions } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Orders from a business's own Shopify store: they wait on /shopify-orders
 * until somebody presses Add to Sales. Needs the app started with
 * SHOPIFY_STANDIN_URL=http://127.0.0.1:4650: a stand-in store answers there.
 */
const PORT = 4650;
test.skip(process.env.SHOPIFY_STANDIN_URL !== `http://127.0.0.1:${PORT}`, `start the app and this suite with SHOPIFY_STANDIN_URL=http://127.0.0.1:${PORT}`);
test.describe.configure({ mode: "serial" });

const db = new PrismaClient();
const t = throwaway("shopord", db);
type Shop = Awaited<ReturnType<typeof t.makeBusiness>>;
let shop: Shop, other: Shop;
let owner: Page, seller: Page;
const KEY = { id: "stand-in-client", value: "stand-in-value" };

const bag = (n: number) => ({ shopMoney: { amount: n.toFixed(2), currencyCode: "LKR" } });
type Line = { title: string; sku: string; price: number; product: number; variant: number; choice?: string; wishes?: Record<string, string>; quantity?: number };
type Made = { n: number; lines: Line[]; discount?: number; delivery?: number; paid: number; refunded?: number; cancelled?: boolean; way?: string; market?: boolean; name?: string; phone?: string; tags?: string[]; changed: Date };
const store = { scopes: ["read_orders", "write_products"], orders: [] as Made[], level1: true, names: true, down: false, asked: [] as string[] };
const pair = (o: Record<string, string>) => Object.entries(o).map(([key, value]) => ({ key, value }));

function asShopify(o: Made, withBuyer: boolean) {
  const full = o.lines.reduce((sum, l) => sum + l.price * (l.quantity ?? 1), 0);
  const pieces = full - (o.discount ?? 0);
  const person = { name: o.name ?? null, phone: o.phone ?? null };
  return {
    id: `gid://shopify/Order/${o.n}`,
    name: `#${o.n}`,
    createdAt: new Date(Date.now() - (5000 - o.n) * 60_000).toISOString(),
    updatedAt: o.changed.toISOString(),
    cancelledAt: o.cancelled ? o.changed.toISOString() : null,
    test: false,
    tags: o.tags ?? [],
    taxesIncluded: true,
    paymentGatewayNames: [o.way ?? "Credit / Debit Card Payments (onepay)"],
    note: null,
    customAttributes: o.market ? pair({ "Bought through": "GemLog Marketplace" }) : [],
    currentTotalPriceSet: bag(pieces + (o.delivery ?? 0)),
    currentSubtotalPriceSet: bag(pieces),
    currentShippingPriceSet: bag(o.delivery ?? 0),
    currentTotalTaxSet: bag(0),
    totalReceivedSet: bag(o.paid),
    totalRefundedSet: bag(o.refunded ?? 0),
    ...(withBuyer ? { phone: null, shippingAddress: person, billingAddress: person } : {}),
    lineItems: {
      nodes: o.lines.map((l) => ({
        title: l.title,
        variantTitle: l.choice ?? "Default Title",
        sku: l.sku,
        currentQuantity: l.quantity ?? 1,
        originalUnitPriceSet: bag(l.price),
        discountedUnitPriceAfterAllDiscountsSet: bag(l.price * (pieces / full)),
        customAttributes: pair(l.wishes ?? {}),
        product: { id: `gid://shopify/Product/${l.product}` },
        variant: { id: `gid://shopify/ProductVariant/${l.variant}` },
      })),
    },
  };
}

const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const send = (data: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
  if (store.down) return send({}, 503);
  if (req.url === "/admin/oauth/access_token") {
    const form = new URLSearchParams(body);
    return form.get("client_id") === KEY.id && form.get("client_secret") === KEY.value ? send({ access_token: "stand-in", expires_in: 86399 }) : send({ error: "invalid_client" }, 401);
  }
  if (req.headers["x-shopify-access-token"] !== "stand-in") return send({}, 401);
  const { query, variables } = JSON.parse(body);
  store.asked.push(query);
  if (query.includes("accessScopes")) return send({ data: { shop: { name: "Test Boutique", currencyCode: "LKR" }, currentAppInstallation: { accessScopes: store.scopes.map((handle) => ({ handle })) } } });
  if (!store.level1) return send({ data: null, errors: [{ message: "This app is not approved to access the Order object. See https://shopify.dev/docs/apps/launch/protected-customer-data for more details." }] });
  const withBuyer = query.includes("shippingAddress");
  if (withBuyer && !store.names) return send({ data: { orders: null }, errors: [{ message: "This app is not approved to use the name field. See https://shopify.dev/docs/apps/launch/protected-customer-data for more details." }] });
  const from = new Date(/updated_at:>='([^']+)'/.exec(variables.q)![1]);
  const found = store.orders.filter((o) => o.changed >= from).sort((a, b) => +a.changed - +b.changed);
  // Two at a time, to try the paging.
  const at = Number(variables.after ?? 0);
  return send({ data: { orders: { pageInfo: { hasNextPage: at + 2 < found.length, endCursor: String(at + 2) }, nodes: found.slice(at, at + 2).map((o) => asShopify(o, withBuyer)) } } });
});

const items: Record<string, string> = {};
test.beforeAll(async ({ browser }) => {
  await new Promise<void>((done) => server.listen(PORT, "127.0.0.1", done));
  await t.removeAll();
  shop = await t.makeBusiness("shop", ["OWNER", "SALES", "CRAFTSMAN"], { name: `Orders ${t.run}`, currency: "LKR" });
  other = await t.makeBusiness("other", ["OWNER"], { name: `Other ${t.run}`, currency: "LKR" });
  const brand = await db.brand.create({ data: { businessId: shop.id, name: `Gem Boutique ${t.run}` } });
  const add = async (sku: string, name: string, price: number, quantity = 1, brandId: string | null = brand.id) =>
    (items[sku] = (await db.inventoryItem.create({ data: { businessId: shop.id, branchId: shop.branchId, brandId, sku, name, category: "LOOSE_STONE", sellingPrice: price, costPrice: price / 2, quantity } })).id);
  await add("GB1", "Blue Sapphire 1.2ct", 50000);
  await add("SN1", "Name Necklace", 24350, 3);
  await add("GB2", "Ruby 0.9ct", 80000);
  await add("GB3", "Spinel 1ct", 30000);
  const shelf = await db.shopifyShelf.create({ data: { businessId: shop.id, brandId: brand.id, store: "www.example.com", collection: "silver", collectionTitle: "Silver", currency: "LKR", branchId: shop.branchId, active: false } });
  // The necklace came from Shopify, in several metals: found by the product's number, whatever its code there.
  await db.shopifyStone.create({ data: { businessId: shop.id, shelfId: shelf.id, productId: "gid://shopify/Product/20", variantId: "gid://shopify/Product/20", handle: "name-necklace", itemId: items.SN1, seen: {} } });
  owner = await t.signIn(browser, "shop", "OWNER");
  seller = await t.signIn(browser, "shop", "SALES");
});
test.afterAll(async () => {
  await t.removeAll();
  await db.$disconnect();
  await new Promise((done) => server.close(done));
});

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
const card = (page: Page, n: number) => page.getByRole("article", { name: `Order #${n}` });
const open = (page: Page) => page.goto("/shopify-orders", { waitUntil: "networkidle" });
const check = async (page: Page) => {
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText("Up to date.")).toBeVisible();
};
const order = (n: number) => db.shopifyOrder.findFirstOrThrow({ where: { businessId: shop.id, name: `#${n}` } });
const stock = async (sku: string) => db.inventoryItem.findUniqueOrThrow({ where: { id: items[sku] }, select: { quantity: true, status: true } });

let connect: ReturnType<typeof recordServerActions>[number];

test("the owner connects the store, and every problem says what to do", async () => {
  await owner.goto("/sales", { waitUntil: "networkidle" });
  await owner.getByRole("main").getByRole("link", { name: "Shopify orders" }).click();
  await owner.waitForURL("**/shopify-orders/connect");
  const calls = recordServerActions(owner);
  const problem = owner.locator('form p[role="alert"]');
  const press = () => owner.getByRole("button", { name: "Connect", exact: true }).click();

  await owner.getByLabel("Shopify address of the store").fill("www.example.com");
  await owner.getByLabel("Client ID").fill(KEY.id);
  await owner.getByLabel("Secret").fill("wrong");
  await press();
  await expect(problem).toContainText("It ends in .myshopify.com");
  await owner.getByLabel("Shopify address of the store").fill("https://admin.shopify.com/store/test-boutique/settings");
  await press();
  await expect(problem).toContainText("doesn't accept this Client ID and secret");

  await owner.getByLabel("Secret").fill(KEY.value);
  store.scopes = ["read_products"];
  await press();
  await expect(problem).toContainText("still needs: read_orders");
  store.scopes = ["read_orders", "write_products"];
  store.level1 = false;
  await press();
  await expect(problem).toContainText("ask for protected customer data");
  store.level1 = true;
  expect(await db.shopifySalesLink.count({ where: { businessId: shop.id } }), "nothing is saved before it works").toBe(0);
  await t.shot(owner, "shopify-connect", 1280, 900);

  store.orders = [
    { n: 1001, lines: [{ title: "Blue Sapphire 1.2ct", sku: "GB1", price: 50000, product: 10, variant: 100 }], discount: 5000, delivery: 500, paid: 45500, name: "Nimal Perera", phone: "+94 77 000 0001", market: true, changed: minutesAgo(30) },
    { n: 1002, lines: [{ title: "Custom Name Necklace", sku: "OLD-CODE", price: 24350, product: 20, variant: 201, choice: "Rose Gold", wishes: { Personalisation: "Amina", "Name design": "Design 4", _app: "hidden" } }], delivery: 500, paid: 24850, way: "Koko: Buy Now Pay Later", name: "Amina Silva", changed: minutesAgo(25) },
    { n: 1003, lines: [{ title: "Ruby 0.9ct", sku: "GB2", price: 80000, product: 30, variant: 300 }], paid: 0, way: "Bank Deposit", name: "Kasun Dias", changed: minutesAgo(20) },
    { n: 1004, lines: [{ title: "Spinel 1ct", sku: "GB3", price: 30000, product: 40, variant: 400 }, { title: "Gift box", sku: "", price: 1000, product: 50, variant: 500 }], paid: 31000, name: "Ruwan Alwis", changed: minutesAgo(15) },
    { n: 1005, lines: [{ title: "Somebody else's stone", sku: "X", price: 1, product: 60, variant: 600 }], paid: 1, tags: ["GemLog Marketplace", "gemlog-1005"], changed: minutesAgo(14) },
    { n: 1006, lines: [{ title: "Spinel 1ct", sku: "GB3", price: 1, product: 40, variant: 400 }], paid: 0, cancelled: true, changed: minutesAgo(13) },
  ];
  await owner.getByLabel("Orders from this day on").fill(new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10));
  await press();
  await owner.waitForURL("**/shopify-orders");
  connect = calls.at(-1)!;
  await expect(owner.getByRole("heading", { name: "Waiting for an invoice (4)" })).toBeVisible();
  const saved = await db.shopifySalesLink.findUniqueOrThrow({ where: { businessId: shop.id } });
  expect(saved.domain).toBe("test-boutique.myshopify.com");
  expect(saved.clientSecretEnc).not.toContain(KEY.value);
  expect(await owner.content()).not.toContain(KEY.value);
  expect(await db.notification.count({ where: { businessId: shop.id, link: "/shopify-orders" } }), "the first look tells nobody").toBe(0);
  expect(store.asked.some((q) => q.includes("mutation")), "nothing is written to the store").toBe(false);
});

test("the list says what is in stock, what is paid and what is missing", async () => {
  await open(seller);
  await expect(card(seller, 1001)).toContainText("Nimal Perera");
  await expect(card(seller, 1001)).toContainText("Marketplace");
  await expect(card(seller, 1001)).toContainText("GB1 in your stock");
  await expect(card(seller, 1002)).toContainText("SN1 in your stock");
  await expect(card(seller, 1002)).toContainText("Personalisation: Amina");
  await expect(card(seller, 1002)).not.toContainText("hidden");
  await expect(card(seller, 1003)).toContainText("Not paid yet");
  await expect(card(seller, 1004)).toContainText("Look: not in your stock list");
  await expect(card(seller, 1005)).toHaveCount(0);
  await expect(card(seller, 1006)).toHaveCount(0);
  await expect(seller.getByRole("link", { name: "Shopify orders (4)" }).first()).toBeAttached();
  await expect(seller.getByRole("link", { name: "Connection" })).toHaveCount(0);
  await t.shot(seller, "shopify-orders", 1280, 900);
  await seller.setViewportSize({ width: 390, height: 844 });
  expect(await seller.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const box of [card(seller, 1001).getByRole("link", { name: "Add to Sales" }), card(seller, 1001).getByRole("button", { name: "No invoice needed" }), seller.getByRole("button", { name: "Check now" })]) {
    expect((await box.boundingBox())!.height, "big enough for a finger").toBeGreaterThanOrEqual(44);
  }
  await t.shot(seller, "shopify-orders-phone", 390, 844);
});

let record: ReturnType<typeof recordServerActions>[number];

test("Add to Sales fills in the invoice; it takes the stock and puts the money in the books", async () => {
  await open(seller);
  await card(seller, 1001).getByRole("link", { name: "Add to Sales" }).click();
  await seller.waitForURL("**/sales/new?shopifyOrderId=*");
  await expect(seller.getByText("Shopify order #1001, bought on the marketplace", { exact: true })).toBeVisible();
  await expect(seller.getByText("Nimal Perera is saved as a customer with this sale.")).toBeVisible();
  await expect(seller.getByLabel("Price each in LKR")).toHaveValue("50000");
  await expect(seller.locator('input[name="discount"]')).toHaveValue("5000");
  await expect(seller.locator('input[name="amountPaid"]')).toHaveValue("45000");
  await expect(seller.locator('select[name="paymentMethod"]')).toHaveValue("CARD");
  await expect(seller.getByText("Total: LKR 45,000.00")).toBeVisible();
  await expect(seller.getByText("Shopify took")).toHaveCount(0);
  await t.shot(seller, "shopify-sale", 1280, 900);
  await t.shot(seller, "shopify-sale-phone", 390, 844);
  const calls = recordServerActions(seller);
  await seller.getByRole("button", { name: "Record sale" }).click();
  await seller.waitForURL(/\/sales\/c[a-z0-9]+$/);
  record = calls.at(-1)!;

  const sale = await db.sale.findFirstOrThrow({ where: { businessId: shop.id }, include: { customer: true, brand: true, payments: true, journalEntry: { include: { lines: true } }, shopifyOrder: true } });
  expect(sale).toMatchObject({ subtotal: 50000, discount: 5000, total: 45000, amountPaid: 45000, paymentStatus: "PAID", paymentMethod: "CARD" });
  expect(sale.customer).toMatchObject({ name: "Nimal Perera", phone: "+94 77 000 0001" });
  expect(sale.brand!.name).toContain("Gem Boutique");
  expect(sale.notes!.replace(/\s+/g, " ")).toContain("Shopify order #1001, bought on the marketplace, delivery LKR 500.00, not in this total");
  expect(sale.shopifyOrder!.name).toBe("#1001");
  expect(sale.journalEntry!.lines.reduce((sum, l) => sum + l.debit - l.credit, 0)).toBeCloseTo(0);
  expect(await stock("GB1")).toEqual({ quantity: 0, status: "SOLD" });
  await open(seller);
  await expect(card(seller, 1001)).toHaveCount(0);
  await expect(seller.getByRole("heading", { name: "Waiting for an invoice (3)" })).toBeVisible();
});

test("an order gets one invoice only, and only from its own shop", async ({ browser }) => {
  const before = await db.sale.count({ where: { businessId: shop.id } });
  const { id } = await order(1001);
  // The same press once more, with a piece that is still in stock.
  const again = await callAction(seller, record, record.body.replaceAll(items.GB1, items.GB3));
  expect(again.text).toContain("This Shopify order has its invoice already");
  await seller.goto(`/sales/new?shopifyOrderId=${id}`, { waitUntil: "networkidle" });
  await expect(seller.getByText("This Shopify order has its invoice already, was put aside or was cancelled.")).toBeVisible();
  await expect(seller.getByRole("button", { name: "Record sale" })).toHaveCount(0);

  const stranger = await t.signIn(browser, "other", "OWNER");
  await stranger.goto(`/sales/new?shopifyOrderId=${(await order(1002)).id}`, { waitUntil: "networkidle" });
  await expect(stranger.getByText("Amina")).toHaveCount(0);
  await expect(stranger.getByRole("button", { name: "Record sale" })).toHaveCount(0);
  await open(stranger);
  await expect(stranger.getByRole("heading", { name: "Connect your Shopify store" })).toBeVisible();
  await stranger.context().close();
  expect(await db.sale.count({ where: { businessId: shop.id } })).toBe(before);
});

test("a piece that isn't in stock is named, and the difference shown until it is right", async () => {
  await open(seller);
  await card(seller, 1004).getByRole("link", { name: "Add to Sales" }).click();
  await seller.waitForURL("**/sales/new?shopifyOrderId=*");
  await expect(seller.getByText("One piece couldn't be filled in:")).toBeVisible();
  await expect(seller.getByText("Gift box, LKR 1,000.00: not in your stock list")).toBeVisible();
  await expect(seller.getByText("Shopify took LKR 31,000.00 for the pieces, and this sale says LKR 30,000.00.")).toBeVisible();
  await expect(seller.locator('input[name="amountPaid"]')).toHaveValue("30000");
  await seller.getByLabel("Price each in LKR").fill("31000");
  await expect(seller.getByText("Shopify took")).toHaveCount(0);
  await expect(seller.locator('input[name="amountPaid"]'), "paid in full follows the total").toHaveValue("31000");
});

test("no invoice needed puts it aside, and it can come back", async () => {
  await open(seller);
  await card(seller, 1004).getByRole("button", { name: "No invoice needed" }).click();
  await expect(card(seller, 1004)).toHaveCount(0);
  await check(seller);
  await expect(card(seller, 1004), "checking doesn't bring it back").toHaveCount(0);
  await seller.getByText("Put aside (1)").click();
  await expect(seller.getByText("Put aside by shop SALES")).toBeVisible();
  await seller.getByRole("button", { name: "Bring back" }).click();
  await expect(card(seller, 1004)).toBeVisible();
});

test("a new order is told once; money that goes back after the invoice is shown", async () => {
  store.orders.push({ n: 1007, lines: [{ title: "Name Necklace", sku: "SN1", price: 24350, product: 20, variant: 202, choice: "Gold", quantity: 1 }], paid: 24350, name: "Tharu Fernando", changed: new Date() });
  Object.assign(store.orders[0], { refunded: 45500, paid: 45500, cancelled: true, changed: new Date() });
  await open(owner);
  await check(owner);
  await expect(card(owner, 1007)).toBeVisible();
  const notices = await db.notification.findMany({ where: { businessId: shop.id, link: "/shopify-orders" } });
  expect(notices.map((n) => n.title)).toEqual(["New Shopify order #1007", "New Shopify order #1007"]); // the owner and the seller
  await expect(owner.getByRole("heading", { name: "Look at these invoices" })).toBeVisible();
  await expect(owner.getByText("Money went back to the buyer in Shopify after the invoice was written.")).toBeVisible();
  await expect(owner.getByText("Paid back", { exact: true })).toBeVisible();
  await t.shot(owner, "shopify-look", 1280, 900);
  await owner.getByRole("button", { name: "It's done" }).click();
  await expect(owner.getByRole("heading", { name: "Look at these invoices" })).toHaveCount(0);
});

test("without the buyers' names it works too, and the name is typed", async () => {
  store.names = false;
  store.orders.push({ n: 1008, lines: [{ title: "Name Necklace", sku: "SN1", price: 24350, product: 20, variant: 202, choice: "Gold" }], paid: 24350, name: "Not Shown", changed: new Date() });
  await open(owner);
  await check(owner);
  await expect(owner.getByText("Shopify doesn't give us the buyers' names")).toBeVisible();
  await expect(card(owner, 1008)).toBeVisible();
  await expect(card(owner, 1002), "a name we had stays").toContainText("Amina Silva");
  await card(owner, 1008).getByRole("link", { name: "Add to Sales" }).click();
  await owner.waitForURL("**/sales/new?shopifyOrderId=*");
  await owner.getByLabel("Buyer's name").fill("Dilani Costa");
  await owner.getByRole("button", { name: "Record sale" }).click();
  await owner.waitForURL(/\/sales\/c[a-z0-9]+$/);
  const { saleId } = await order(1008);
  const sale = await db.sale.findUniqueOrThrow({ where: { id: saleId! }, include: { customer: true } });
  expect(sale.customer!.name).toBe("Dilani Costa");
  expect(await stock("SN1")).toEqual({ quantity: 2, status: "IN_STOCK" });

  // The invoice deleted again: the piece is back, and so is the order.
  await db.shopifyOrder.updateMany({ where: { id: (await order(1007)).id }, data: { dismissedAt: new Date() } });
  owner.once("dialog", (d) => d.accept());
  await owner.getByRole("button", { name: /delete/i }).first().click();
  await expect.poll(async () => (await order(1008)).saleId).toBeNull();
  expect((await stock("SN1")).quantity).toBe(3);
  await open(owner);
  await expect(card(owner, 1008)).toBeVisible();
  store.names = true;
});

test("when Shopify can't be read, the page says so and keeps the orders", async () => {
  store.down = true;
  await open(seller);
  await seller.getByRole("button", { name: "Check now" }).click();
  await expect(seller.locator('form p[role="alert"]')).toContainText(/busy|reached/);
  await expect(card(seller, 1002)).toBeVisible();
  store.down = false;
  await seller.reload({ waitUntil: "networkidle" });
  await expect(seller.getByText("New orders can't come in at the moment.")).toBeVisible();
  await check(seller);
  await expect(seller.getByText("New orders can't come in at the moment.")).toHaveCount(0);
});

test("only who may: the key is for Owner and Admin, the orders for their own branch", async ({ browser }) => {
  await seller.goto("/shopify-orders/connect", { waitUntil: "networkidle" });
  await expect(seller.getByText("You don't have access to this page.")).toBeVisible();
  await open(seller);
  const before = await db.shopifySalesLink.findUniqueOrThrow({ where: { businessId: shop.id } });
  expect((await callAction(seller, connect, connect.body.replaceAll("test-boutique", "elsewhere"))).status).toBe(500);
  expect(await db.shopifySalesLink.findUniqueOrThrow({ where: { businessId: shop.id }, select: { domain: true } })).toEqual({ domain: before.domain });

  const craftsman = await t.signIn(browser, "shop", "CRAFTSMAN");
  await open(craftsman);
  await expect(craftsman.getByText("You don't have access to this page.")).toBeVisible();
  await craftsman.context().close();

  const second = await db.branch.create({ data: { name: "Second", businessId: shop.id } });
  await db.shopifySalesLink.update({ where: { businessId: shop.id }, data: { branchId: second.id } });
  await open(seller);
  await expect(seller.getByText("These orders belong to another branch.")).toBeVisible();
  await expect(seller.getByRole("link", { name: /Shopify orders/ })).toHaveCount(0);
  await seller.goto(`/sales/new?shopifyOrderId=${(await order(1002)).id}`, { waitUntil: "networkidle" });
  await expect(seller.getByText("Amina")).toHaveCount(0);
  await db.shopifySalesLink.update({ where: { businessId: shop.id }, data: { branchId: shop.branchId } });
});

test("disconnecting deletes the key, and invoiced orders never come in twice", async () => {
  await owner.goto("/shopify-orders/connect", { waitUntil: "networkidle" });
  await owner.getByText("Disconnect the store").click();
  await owner.getByRole("button", { name: "Disconnect" }).click();
  await expect.poll(() => db.shopifySalesLink.count({ where: { businessId: shop.id } })).toBe(0);
  expect((await db.shopifyOrder.findMany({ where: { businessId: shop.id }, select: { name: true }, orderBy: { name: "asc" } })).map((o) => o.name)).toEqual(["#1001", "#1007"]);

  await owner.goto("/shopify-orders/connect", { waitUntil: "networkidle" });
  await owner.getByLabel("Shopify address of the store").fill("test-boutique");
  await owner.getByLabel("Client ID").fill(KEY.id);
  await owner.getByLabel("Secret").fill(KEY.value);
  await owner.getByLabel("Orders from this day on").fill(new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10));
  await owner.getByRole("button", { name: "Connect", exact: true }).click();
  await owner.waitForURL("**/shopify-orders");
  await expect(card(owner, 1002)).toBeVisible();
  await expect(card(owner, 1001)).toHaveCount(0);
  await expect(card(owner, 1007)).toHaveCount(0);
});
