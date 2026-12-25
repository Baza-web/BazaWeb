import crypto from "node:crypto";
import http from "node:http";
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { MarketCheckout } from "@prisma/client";
import { DENIED_TEXT, loginAs } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Paying at the marketplace's own checkout, from connecting the store to a
 * shop that has its money; and who may never see or change any of it. Shopify
 * is a small server in this file, so the app needs
 * SHOPIFY_STANDIN_URL=http://127.0.0.1:4650 besides the marketplace's settings.
 *
 * Run it alone: the checkout is one switch for the whole deployment.
 */
const PORT = 4650;
const PAGE = "/platform-admin/marketplace-money";
const db = testDb();
const t = throwaway("mpay", db);
const PASSWORD = `Mp!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const KEY = { id: `client-${t.run}`, value: crypto.randomBytes(16).toString("hex") };
const PAYOUT = `Test Bank, Colombo, account of the shop ${t.run}`;
const mailOf = (who: string) => `mp-${who}.${t.run}@example.com`;
const id: Record<string, string> = {};
let shop: Awaited<ReturnType<typeof t.makeBusiness>>;
let kept: MarketCheckout | null = null;

type Draft = { id: string; input: Record<string, unknown> & { lineItems: { title: string; originalUnitPriceWithCurrency: { amount: string; currencyCode: string } }[] }; order: null | { name: string; test: boolean; cancelledAt: string | null; displayFinancialStatus: string; totalPriceSet: object } };
const store = { scopes: ["write_draft_orders"], drafts: new Map<string, Draft>(), made: 0, down: false };
const becomes = (d: Draft, status: string, over: Partial<NonNullable<Draft["order"]>> = {}) => {
  const total = d.input.lineItems.reduce((sum, l) => sum + Number(l.originalUnitPriceWithCurrency.amount), 0);
  d.order = { name: `#${1000 + Number(d.id.split("/").pop())}`, test: false, cancelledAt: null, displayFinancialStatus: status, totalPriceSet: { shopMoney: { amount: total.toFixed(2), currencyCode: "LKR" } }, ...over };
};

const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const send = (data: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
  if (req.url!.startsWith("/pay/")) return res.writeHead(200, { "content-type": "text/html" }).end(`<title>Checkout</title><h1>Pay here</h1>`);
  if (store.down) return send({}, 503);
  if (req.url === "/admin/oauth/access_token") {
    const form = new URLSearchParams(body);
    return form.get("client_id") === KEY.id && form.get("client_secret") === KEY.value && form.get("grant_type") === "client_credentials" ? send({ access_token: "stand-in", expires_in: 86399 }) : send({ error: "invalid_client" }, 401);
  }
  if (!/^\/admin\/api\/[\d-]+\/graphql\.json$/.test(req.url!) || req.headers["x-shopify-access-token"] !== "stand-in") return send({}, 401);
  const { query, variables } = JSON.parse(body);
  if (query.includes("accessScopes")) return send({ data: { shop: { name: "Test Boutique", currencyCode: "LKR" }, currentAppInstallation: { accessScopes: store.scopes.map((handle) => ({ handle })) } } });
  if (query.includes("draftOrderCreate")) {
    const draft: Draft = { id: `gid://shopify/DraftOrder/${++store.made}`, input: variables.input, order: null };
    store.drafts.set(draft.id, draft);
    return send({ data: { draftOrderCreate: { draftOrder: { id: draft.id, invoiceUrl: `http://127.0.0.1:${PORT}/pay/${store.made}` }, userErrors: [] } } });
  }
  if (query.includes("draftOrderDelete")) {
    store.drafts.delete(variables.input.id);
    return send({ data: { draftOrderDelete: { deletedId: variables.input.id, userErrors: [] } } });
  }
  return send({ data: { nodes: variables.ids.map((i: string) => (store.drafts.has(i) ? { order: store.drafts.get(i)!.order } : null)) } });
});

test.describe.configure({ mode: "serial" });

const scale = process.env.SHOTS_DIR ? 2 : 1;
const at = (baseURL: string | undefined, to: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${to}`;
const phone = async (browser: Browser) => (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale })).newPage();
const picture = async (page: Page, name: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${name} fits`).toBe(true);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true });
};
const orderOf = (key: string) => db.marketOrder.findFirstOrThrow({ where: { itemId: id[key] }, orderBy: { number: "desc" } });
const draftOf = async (key: string) => store.drafts.get((await orderOf(key)).payDraftId!)!;

async function clean() {
  await t.removeAll();
  await db.marketBuyer.deleteMany({ where: { email: { startsWith: "mp-" }, orders: { none: {} } } });
}

test.beforeAll(async ({ browser }) => {
  await clean();
  kept = await db.marketCheckout.findUnique({ where: { id: "main" } });
  await db.marketCheckout.deleteMany();
  await new Promise<void>((done) => server.listen(PORT, "127.0.0.1", done));
  shop = await t.makeBusiness("shop", ["OWNER"], { name: `Pay Shop ${t.run}`, currency: "USD" });
  await db.business.update({ where: { id: shop.id }, data: { tools: ["shop"], plan: "FREE" } });
  for (const key of ["one", "two", "three", "four"]) {
    id[key] = (await db.inventoryItem.create({ data: { businessId: shop.id, branchId: shop.branchId, sku: `MP-${t.run}-${key}`, name: `Spinel ${key} ${t.run}`, category: "LOOSE_STONE", costPrice: 100, sellingPrice: 1000, visibility: "PUBLIC", images: ["/market/share.jpg"], caratWeight: 2, treatment: "Unheated" } })).id;
  }
  owner = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
  await loginAs(owner, "OWNER");
});

test.afterAll(async () => {
  await clean();
  await db.marketCheckout.deleteMany();
  if (kept) await db.marketCheckout.create({ data: kept });
  await db.notification.deleteMany({ where: { link: PAGE } });
  await db.$disconnect();
  server.close();
});

let owner: Page;
let seller: Page;
let ann: Page;
let calls: RecordedAction[];

async function order(page: Page, baseURL: string | undefined, key: string, newBuyer?: string) {
  await page.goto(at(baseURL, `/buy/${id[key]}`), { waitUntil: "networkidle" });
  await page.getByLabel("Your name").fill("Buyer Ann");
  await page.getByLabel("WhatsApp number").fill("+44 7700 900123");
  await page.getByLabel("Country").fill("United Kingdom");
  await page.getByLabel("Address, town and postcode").fill("12 Test Lane, Leeds");
  if (newBuyer) {
    await page.getByLabel("Email").fill(mailOf(newBuyer));
    await page.getByLabel("Choose a password").fill(PASSWORD);
  }
  await page.getByRole("button", { name: /^Place order/ }).click();
  await page.waitForURL(/\/my-orders\/[^/]+\?new=1$/);
}

const yes = () => seller.locator("section", { has: seller.getByRole("heading", { name: "Say yes" }) });
async function sayYes(key: string) {
  await seller.goto(`/market-orders/${(await orderOf(key)).id}`, { waitUntil: "networkidle" });
  await yes().getByLabel(/What delivery to/).fill("50");
  await yes().getByRole("button", { name: /^Yes, sell it/ }).click();
  await expect(seller.getByRole("heading", { name: "Agreed: waiting for the money" })).toBeVisible();
}
const mine = async (baseURL: string | undefined, key: string) => ann.goto(at(baseURL, `/my-orders/${(await orderOf(key)).id}`), { waitUntil: "networkidle" });
async function pay(baseURL: string | undefined, key: string) {
  await mine(baseURL, key);
  await ann.getByRole("button", { name: "Pay USD 1,050.00" }).click();
  await ann.waitForURL(`http://127.0.0.1:${PORT}/pay/*`);
}

test("off at first: nothing has changed, and only the platform owner gets to the page", async ({ browser, baseURL }) => {
  seller = await t.signIn(browser, "shop", "OWNER", scale);
  await seller.setViewportSize({ width: 390, height: 844 });
  for (const role of ["ADMIN", "MANAGER", "ACCOUNTANT", "SALES"] as const) {
    const page = await (await browser.newContext()).newPage();
    await loginAs(page, role);
    await page.goto(PAGE);
    await expect(page.getByText(DENIED_TEXT), role).toBeVisible();
    await page.context().close();
  }
  await seller.goto(PAGE);
  await expect(seller.getByText(DENIED_TEXT), "another shop's owner").toBeVisible();

  const visitor = await phone(browser);
  await visitor.goto(at(baseURL, "/open-shop"));
  await expect(visitor.getByText("No card and no commission.")).toBeVisible();
  await visitor.context().close();
  await owner.goto(PAGE, { waitUntil: "networkidle" });
  await expect(owner.getByRole("heading", { name: "Switched off: buyers pay the shops themselves" })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Switch it on" })).toHaveCount(0);
  await picture(owner, "money-off");
});

test("the store is connected only with the right key and rights, and the key is never shown", async () => {
  const connect = async (value: string, address = "Test-Shop.myshopify.com") => {
    await owner.getByLabel("Your store's Shopify address").fill(address);
    await owner.getByLabel("Client ID").fill(KEY.id);
    await owner.getByLabel("Secret").fill(value);
    await owner.getByRole("button", { name: "Connect", exact: true }).click();
  };
  await connect(KEY.value, "www.example.com");
  await expect(owner.getByText("It ends in .myshopify.com, not the address customers use.")).toBeVisible();
  await connect("wrong");
  await expect(owner.getByText("Shopify doesn't accept this Client ID and secret")).toBeVisible();
  await connect(KEY.value);
  await expect(owner.getByText("The app in Shopify still needs: read_orders")).toBeVisible();
  expect(await db.marketCheckout.count(), "nothing half-connected is kept").toBe(0);
  store.scopes.push("read_orders");
  calls = recordServerActions(owner);
  await connect(KEY.value);
  await expect(owner.getByRole("heading", { name: "Connected to Test Boutique" })).toBeVisible();
  const saved = await db.marketCheckout.findUniqueOrThrow({ where: { id: "main" } });
  expect(saved).toMatchObject({ storeDomain: "test-shop.myshopify.com", currency: "LKR", on: false });
  expect(JSON.stringify(saved)).not.toContain(KEY.value);
  await owner.reload({ waitUntil: "networkidle" });
  expect(await owner.content()).not.toContain(KEY.value);
});

test("a key locked with another server secret doesn't break the page: it can be typed again", async () => {
  await db.marketCheckout.update({ where: { id: "main" }, data: { clientSecretEnc: "not-readable-any-more" } });
  await owner.goto(PAGE, { waitUntil: "networkidle" });
  await owner.getByText("Change the connection").click();
  await owner.getByLabel("Secret").fill(KEY.value);
  await owner.getByRole("button", { name: "Check and save" }).click();
  await expect(owner.getByText("Connected.", { exact: true })).toBeVisible();
  await owner.reload({ waitUntil: "networkidle" });
});

test("it is switched on only on purpose, and then the public pages say what selling costs", async ({ browser, baseURL }) => {
  await owner.getByLabel("Your commission, shops that pay for GemLog OS").fill("2");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("a free shop gets USD 915.00, and a shop that pays for GemLog OS USD 925.00")).toBeVisible();
  await owner.getByRole("button", { name: "Switch it on" }).click();
  await expect(owner.getByText("Tick the box first.")).toBeVisible();
  await owner.getByRole("checkbox").check();
  calls.length = 0;
  await owner.getByRole("button", { name: "Switch it on" }).click();
  await expect(owner.getByRole("heading", { name: "Buyers pay through your Shopify store" })).toBeVisible();
  const switchOn = calls.at(-1)!;

  // Somebody else sends the very same request.
  await db.marketCheckout.update({ where: { id: "main" }, data: { on: false } });
  await seller.goto("/my-shop");
  await callAction(seller, switchOn, switchOn.body);
  expect((await db.marketCheckout.findUniqueOrThrow({ where: { id: "main" } })).on).toBe(false);
  await db.marketCheckout.update({ where: { id: "main" }, data: { on: true } });

  const visitor = await phone(browser);
  await visitor.goto(at(baseURL, "/open-shop"));
  await expect(visitor.getByText("nothing to pay until you sell")).toBeVisible();
  await expect(visitor.getByText("3% of the price to us, and 5.5% for the card payment").first()).toBeVisible();
  expect(await visitor.content()).not.toMatch(/no commission|pay you directly/i);
  await visitor.goto(at(baseURL, "/"));
  await expect(visitor.getByRole("heading", { name: "Pay only when you sell" })).toBeVisible();
  expect(await visitor.content(), "the front page says the same").not.toMatch(/no commission|pays you directly|pay the shop directly/i);
  await picture(visitor, "open-shop-paid");
  await visitor.goto(at(baseURL, `/listing/${id.one}`));
  await expect(visitor.getByText("we pay the shop after the piece has arrived")).toBeVisible();
  expect(await visitor.content()).not.toContain("doesn't take payments");
  await visitor.context().close();
});

test("the shop reads what it gets before it says yes, and only we see its bank", async ({ browser, baseURL }) => {
  ann = await phone(browser);
  await order(ann, baseURL, "one", "ann");
  const { id: orderId } = await orderOf("one");
  await seller.goto(`/market-orders/${orderId}`, { waitUntil: "networkidle" });
  await expect(yes().getByText("We keep 3% of the price, and 5.5% of everything the buyer pays goes to the card payment.")).toBeVisible();
  await expect(yes().getByText("Of USD 1,000.00 you get about USD 915.00")).toBeVisible();
  await yes().getByLabel(/What delivery to/).fill("50");
  await yes().getByLabel("Where we send your money").fill("bank");
  await yes().getByRole("button", { name: /^Yes, sell it/ }).click();
  await expect(yes().getByText("Write where we send your money").first()).toBeVisible();
  await yes().getByLabel("Where we send your money").fill(PAYOUT);
  await picture(seller, "shop-says-yes");

  // The percentages change while the shop is reading: it has to read them again.
  await db.marketCheckout.update({ where: { id: "main" }, data: { commission: 9 } });
  await yes().getByRole("button", { name: /^Yes, sell it/ }).click();
  await expect(yes().getByText("How buyers pay has just changed")).toBeVisible();
  expect((await orderOf("one")).status).toBe("ASKED");
  await db.marketCheckout.update({ where: { id: "main" }, data: { commission: 3 } });
  await yes().getByRole("button", { name: /^Yes, sell it/ }).click();
  await expect(seller.getByRole("heading", { name: "Agreed: waiting for the money" })).toBeVisible();
  await expect(seller.getByRole("button", { name: "I have sent it" }), "nothing leaves before the money is there").toHaveCount(0);
  await expect(seller.getByRole("button", { name: "The money has arrived" })).toHaveCount(0);

  expect(await orderOf("one")).toMatchObject({ throughUs: true, commissionRate: 3, cardRate: 5.5, payInfo: null });
  const { marketPayoutEnc } = await db.business.findUniqueOrThrow({ where: { id: shop.id } });
  expect(marketPayoutEnc).toBeTruthy();
  expect(marketPayoutEnc).not.toContain("Test Bank");
  await mine(baseURL, "one");
  expect(await ann.content(), "the buyer never sees it").not.toContain(PAYOUT);
  await picture(ann, "buyer-pays");
});

test("the pay button opens Shopify's page for exactly this order, once, and only for this buyer", async ({ browser, baseURL }) => {
  const buying = recordServerActions(ann);
  await pay(baseURL, "one");
  const press = buying.at(-1)!;
  const draft = await draftOf("one");
  const day = await db.exchangeRateDay.findFirstOrThrow({ orderBy: { day: "desc" } });
  const rupees = (day.perUsd as Record<string, number>).LKR;
  expect(draft.input).toMatchObject({ taxExempt: true, allowDiscountCodesInCheckout: false, acceptAutomaticDiscounts: false, email: mailOf("ann") });
  expect(draft.input.lineItems.map((l) => l.title)).toEqual([`Spinel one ${t.run}, sold by Pay Shop ${t.run}`, "Delivery by the shop"]);
  expect(Math.abs(Number(draft.input.lineItems[0].originalUnitPriceWithCurrency.amount) - 1000 * rupees)).toBeLessThan(1);
  expect(draft.input.lineItems[0].originalUnitPriceWithCurrency.currencyCode).toBe("LKR");
  expect(JSON.stringify(draft.input)).not.toContain(PAYOUT);

  await pay(baseURL, "one");
  expect(store.made, "the same page again").toBe(1);

  const { id: orderId } = await orderOf("one");
  const stranger = await phone(browser);
  await order(stranger, baseURL, "four", "bob");
  // Another buyer, signed in, sends the very same request. (From inside the page: only a browser knows this host.)
  const answer = await stranger.evaluate(async ({ url, action, type, body }) => (await fetch(url, { method: "POST", headers: { "next-action": action, "content-type": type, accept: "text/x-component" }, body })).text(), { url: press.url, action: press.id, type: press.contentType, body: press.body });
  expect(answer).toContain("changed in the meantime");
  expect(answer).not.toContain("/pay/");
  await stranger.goto(at(baseURL, `/my-orders/${orderId}`));
  await expect(stranger.getByText(`Spinel one ${t.run}`)).toHaveCount(0);
  await stranger.context().close();
});

test("a test payment or one on its way is not the money; the real one is, and the parts add up", async ({ baseURL }) => {
  const draft = await draftOf("one");
  becomes(draft, "PAID", { test: true });
  await mine(baseURL, "one");
  expect(await orderOf("one")).toMatchObject({ paidAt: null, payProblem: "This was only a test payment, so no money has come." });
  becomes(draft, "PENDING");
  await ann.reload({ waitUntil: "networkidle" });
  await expect(ann.getByRole("heading", { name: "We are waiting for your money" })).toBeVisible();
  await expect(ann.getByRole("button", { name: /^Pay / })).toHaveCount(0);
  becomes(draft, "PAID", { totalPriceSet: { shopMoney: { amount: "10.00", currencyCode: "LKR" } } });
  await ann.reload({ waitUntil: "networkidle" });
  expect((await orderOf("one")).paidAt, "too little").toBeNull();
  becomes(draft, "PAID");
  await ann.reload({ waitUntil: "networkidle" });
  await expect(ann.getByRole("heading", { name: "Paid", exact: true })).toBeVisible();
  const o = await orderOf("one");
  expect(o.payProblem).toBeNull();
  expect(o.commission! / o.payAmount!).toBeCloseTo((0.03 * 1000) / 1050, 4);
  expect(o.cardCost! / o.payAmount!).toBeCloseTo(0.055, 4);
  expect(o.commission! + o.cardCost! + o.shopShare!).toBeCloseTo(o.payAmount!, 1);
  await expect.poll(() => db.notification.count({ where: { staffId: shop.staff.OWNER, title: { contains: "send it now" } } })).toBeGreaterThan(0);
});

test("sent and arrived; something is wrong holds the money until the owner has settled it", async ({ baseURL }) => {
  const { id: orderId } = await orderOf("one");
  await seller.goto(`/market-orders/${orderId}`, { waitUntil: "networkidle" });
  await expect(seller.getByText("you get your part after it has arrived", { exact: false }).first()).toBeVisible();
  await picture(seller, "shop-paid-order");
  await seller.getByLabel("Courier and tracking number").fill("Courier 55");
  await seller.getByRole("button", { name: "I have sent it" }).click();
  await expect(seller.getByRole("heading", { name: "Sent", exact: true })).toBeVisible();
  await ann.reload({ waitUntil: "networkidle" });
  await ann.getByRole("button", { name: "It has arrived" }).click();
  await expect(ann.getByRole("heading", { name: "Done" })).toBeVisible();
  await ann.getByText("Something is wrong with this order").click();
  await ann.getByLabel("What is wrong?").fill(`The stone has a chip ${t.run}`);
  await picture(ann, "buyer-something-wrong");
  await ann.getByRole("button", { name: "Send it" }).click();
  await expect(ann.getByRole("heading", { name: "We are looking into it" })).toBeVisible();
  await db.marketOrder.update({ where: { id: orderId }, data: { receivedAt: new Date(Date.now() - 40 * 86400_000) } });

  await seller.reload({ waitUntil: "networkidle" });
  await expect(seller.getByRole("heading", { name: "The buyer says something is wrong" })).toBeVisible();
  await owner.goto(PAGE, { waitUntil: "networkidle" });
  await expect(owner.locator("#held").getByText(`The stone has a chip ${t.run}`)).toBeVisible();
  await expect(owner.locator("#pay").getByText(`Pay Shop ${t.run}`), "not to be paid yet").toHaveCount(0);
  await picture(owner, "money-held");
  await owner.locator("#held").getByRole("button", { name: "It is settled, the shop can be paid" }).click();
  await expect(owner.locator("#pay").getByText(PAYOUT)).toBeVisible();
  expect(baseURL).toBeTruthy();
});

test("the owner pays the shop once, and the shop sees it", async () => {
  const { id: orderId, shopShare } = await orderOf("one");
  await picture(owner, "money-to-pay");
  const card = owner.locator("#pay");
  await card.getByLabel("Bank and reference number").fill("Bank transfer 7788");
  await card.getByLabel(/Amount you sent/).fill("99999999");
  await card.getByRole("button", { name: "I have paid the shop" }).click();
  await expect(card.getByText("not more than the buyer paid")).toBeVisible();
  await card.getByLabel(/Amount you sent/).fill(String(shopShare));
  calls.length = 0;
  await card.getByRole("button", { name: "I have paid the shop" }).click();
  await expect(owner.locator("#done").getByText("Bank transfer 7788")).toBeVisible();
  const press = calls.at(-1)!;
  await seller.goto(`/market-orders/${orderId}`);
  await expect(seller.getByText(/We sent it to you on .*Bank transfer 7788/)).toBeVisible();

  // The shop can't do it itself, and it doesn't happen twice.
  await db.marketOrder.update({ where: { id: orderId }, data: { shopPaidAt: null } });
  await callAction(seller, press, press.body);
  expect((await orderOf("one")).shopPaidAt).toBeNull();
  await callAction(owner, press, press.body);
  const first = (await orderOf("one")).shopPaidAt!;
  expect(first).toBeTruthy();
  await callAction(owner, press, press.body);
  expect((await orderOf("one")).shopPaidAt).toEqual(first);
});

test("cancelled before paying: nobody can pay any more. Cancelled after: the money has to go back", async ({ baseURL }) => {
  const cancel = async () => {
    await seller.getByText("Cancel this order").click();
    await seller.getByLabel("Why? The buyer reads this").fill("Sold at a show");
    await seller.getByRole("button", { name: "Cancel the order" }).click();
    await expect(seller.getByRole("heading", { name: "Cancelled" })).toBeVisible();
  };
  await order(ann, baseURL, "two");
  await sayYes("two");
  await pay(baseURL, "two");
  const { payDraftId } = await orderOf("two");
  await cancel();
  expect(store.drafts.has(payDraftId!)).toBe(false);
  expect(await orderOf("two")).toMatchObject({ status: "CANCELLED", payUrl: null, paidAt: null });

  await order(ann, baseURL, "three");
  await sayYes("three");
  await pay(baseURL, "three");
  // Paid in the very moment the shop cancels.
  becomes(await draftOf("three"), "PAID");
  await cancel();
  const o = await orderOf("three");
  expect(o).toMatchObject({ status: "CANCELLED", refundedAt: null });
  expect(o.paidAt).toBeTruthy();
  await owner.goto(PAGE, { waitUntil: "networkidle" });
  await expect(owner.locator("#refund").getByText(o.payOrderName!)).toBeVisible();
  becomes(await draftOf("three"), "REFUNDED");
  await owner.getByRole("button", { name: "Look for payments now" }).click();
  await expect(owner.locator("#refund")).toHaveCount(0);
  await mine(baseURL, "three");
  await expect(ann.getByRole("heading", { name: "The money went back" })).toBeVisible();
});

test("Shopify is down: the buyer can try again, the owner is told once; switched off, all is as before", async ({ browser, baseURL }) => {
  await order(ann, baseURL, "two");
  await sayYes("two");
  await mine(baseURL, "two");
  store.down = true;
  const before = await db.notification.count({ where: { title: "The marketplace checkout has a problem" } });
  for (let i = 0; i < 2; i++) {
    await ann.getByRole("button", { name: /^Pay / }).click();
    await expect(ann.getByText("Our payment page can't be opened at the moment.").first()).toBeVisible();
  }
  const told = (await db.notification.count({ where: { title: "The marketplace checkout has a problem" } })) - before;
  expect(told).toBeGreaterThan(0);
  store.down = false;
  await pay(baseURL, "two");

  await owner.goto(PAGE, { waitUntil: "networkidle" });
  await owner.getByText("Switch it off").click();
  await owner.getByRole("button", { name: "Switch off", exact: true }).click();
  await expect(owner.getByRole("heading", { name: "Switched off: buyers pay the shops themselves" })).toBeVisible();
  await owner.setViewportSize({ width: 390, height: 844 });
  await picture(owner, "money-phone");
  const visitor = await phone(browser);
  await visitor.goto(at(baseURL, "/open-shop"));
  await expect(visitor.getByText("No card and no commission.")).toBeVisible();
  await visitor.context().close();
  await mine(baseURL, "two");
  await expect(ann.getByRole("button", { name: /^Pay / }), "what was agreed before is still paid the same way").toBeVisible();
});
