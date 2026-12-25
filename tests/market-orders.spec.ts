import crypto from "node:crypto";
import { test, expect, type Browser, type Page } from "@playwright/test";
import type { Prisma } from "@prisma/client";
import { DENIED_TEXT } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Buying on the marketplace: a stranger orders a piece or offers a price, makes
 * an account in that same last step, and the shop answers, keeps the piece and
 * sends it. And who must never see or change any of it.
 *
 * Needs TENANT_SUBDOMAIN_SUFFIX=.localhost and GEMFLOW_HOME_HOST=gemlog.localhost.
 */
const db = testDb();
const t = throwaway("morder", db);
const PASSWORD = `Mo!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const HIDDEN_PRICE = 73456;
const ADDRESS = `12 Test Lane ${t.run}, Leeds LS1 1AA`;
const PAY = `Test Bank, account of the shop ${t.run}`;
const mailOf = (who: string) => `mo-${who}.${t.run}@example.com`;
const id: Record<string, string> = {};
let free: Awaited<ReturnType<typeof t.makeBusiness>>;
let whole: Awaited<ReturnType<typeof t.makeBusiness>>;

test.describe.configure({ mode: "serial" });

const at = (baseURL: string | undefined, to: string, host = "gemlog") => `http://${host}.localhost:${new URL(baseURL!).port}${to}`;
const visitor = async (browser: Browser) => (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 })).newPage();
const picture = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const piece = (key: string) => db.inventoryItem.findUniqueOrThrow({ where: { id: id[key] } });
const latest = (key: string) => db.marketOrder.findFirstOrThrow({ where: { itemId: id[key] }, orderBy: { number: "desc" } });

async function clean() {
  await t.removeAll();
  await db.marketBuyer.deleteMany({ where: { email: { startsWith: "mo-" }, orders: { none: {} } } });
}

test.beforeAll(async () => {
  await clean();
  free = await t.makeBusiness("free", ["OWNER", "SALES"], { name: `Free Shop ${t.run}`, currency: "USD" });
  whole = await t.makeBusiness("whole", ["OWNER"], { name: `Whole Shop ${t.run}`, currency: "USD" });
  await db.business.update({ where: { id: free.id }, data: { tools: ["shop"], plan: "FREE" } });
  const add = async (key: string, business: typeof free, data: Partial<Prisma.InventoryItemUncheckedCreateInput> = {}) => {
    id[key] = (
      await db.inventoryItem.create({
        data: { businessId: business.id, branchId: business.branchId, sku: `MO-${t.run}-${key}`, name: `Sapphire ${key} ${t.run}`, category: "LOOSE_STONE", costPrice: 100, sellingPrice: 1200, visibility: "PUBLIC", images: ["/market/share.jpg"], caratWeight: 2, treatment: "Heated", ...data },
      })
    ).id;
  };
  await add("one", free);
  await add("deal", free);
  await add("asked", free, { sellingPrice: HIDDEN_PRICE, publicShowPrice: false });
  await add("pair", free, { quantity: 2 });
  await add("late", free);
  await add("invoiced", whole);
});

test.afterAll(async () => {
  await clean();
  await db.$disconnect();
});

/** Fills in the delivery part, and the account part for somebody new. */
async function fill(page: Page, who: string, fresh: boolean) {
  await page.getByLabel("Your name").fill(`Buyer ${who}`);
  await page.getByLabel("WhatsApp number").fill("+44 7700 900123");
  await page.getByLabel("Country").fill("United Kingdom");
  await page.getByLabel("Address, town and postcode").fill(ADDRESS);
  if (!fresh) return;
  await page.getByLabel("Email").fill(mailOf(who));
  await page.getByLabel("Choose a password").fill(PASSWORD);
}

async function signInAs(browser: Browser, baseURL: string | undefined, who: string) {
  const page = await visitor(browser);
  await page.goto(at(baseURL, "/my-orders"), { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(mailOf(who));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/my-orders");
  return page;
}

async function offer(page: Page, baseURL: string | undefined, key: string, who: string, amount: string, fresh = false) {
  await page.goto(at(baseURL, `/buy/${id[key]}?offer=1`), { waitUntil: "networkidle" });
  await page.getByLabel("Your offer in USD").fill(amount);
  await fill(page, who, fresh);
  await page.getByRole("button", { name: "Send my offer" }).click();
}

const sayYes = async (page: Page, delivery = "45") => {
  const box = page.locator("section", { has: page.getByRole("heading", { name: "Say yes" }) });
  await box.getByLabel(/What delivery to/).fill(delivery);
  await box.getByLabel("How the buyer pays you").fill(PAY);
  await box.getByRole("button", { name: /^Yes, sell it/ }).click();
};

let ann: Page;
let owner: Page;
let accept: RecordedAction;

test("a stranger orders a piece, and makes an account only in that last step", async ({ browser, baseURL }) => {
  ann = await visitor(browser);
  await ann.goto(at(baseURL, `/listing/${id.one}`), { waitUntil: "networkidle" });
  await expect(ann.getByRole("link", { name: "Message the seller on WhatsApp" })).toBeVisible();
  expect(await fits(ann)).toBe(true);
  await picture(ann, "listing-buy-phone");
  await ann.getByRole("link", { name: "Buy it" }).click();
  await ann.waitForURL(`**/buy/${id.one}`);
  await expect(ann.getByRole("heading", { level: 1 })).toHaveText("Order this piece");
  expect(await fits(ann)).toBe(true);
  await picture(ann, "buy-phone");

  await ann.waitForLoadState("networkidle");
  await fill(ann, "ann", true);
  await ann.getByLabel("WhatsApp number").fill("0771234567");
  const send = ann.getByRole("button", { name: "Place order, USD 1,200.00" });
  await send.click();
  await expect(ann.getByText("That number isn't complete.").first()).toBeVisible();
  await expect(ann.getByLabel("Address, town and postcode"), "nothing typed is lost").toHaveValue(ADDRESS);
  expect(await db.marketBuyer.count({ where: { email: mailOf("ann") } }), "no account without an order").toBe(0);
  await ann.getByLabel("WhatsApp number").fill("+44 7700 900123");
  await ann.getByLabel("A question or a wish").fill(`Can I see a video? ${t.run}`);
  await send.click();
  await ann.waitForURL(/\/my-orders\/[^/]+\?new=1$/);
  await expect(ann.getByRole("heading", { name: "Your order is with the shop" })).toBeVisible();
  await expect(ann.getByText("Don't pay anything yet.")).toBeVisible();
  expect(await fits(ann)).toBe(true);

  const order = await latest("one");
  expect(order).toMatchObject({ status: "ASKED", isOffer: false, amount: 1200, currency: "USD", businessId: free.id, buyerPhone: "447700900123" });
  await expect.poll(() => db.notification.count({ where: { staffId: free.staff.OWNER, link: `/market-orders/${order.id}` } }), "the owner is told").toBe(1);
  expect(await db.notification.count({ where: { staffId: free.staff.SALES } }), "only who may answer is told").toBe(0);

  // The same piece again: the open order instead of a second one.
  await ann.goto(at(baseURL, `/buy/${id.one}`));
  await expect(ann.getByText("You have asked for this piece already")).toBeVisible();
});

test("the shop says yes: the piece is kept, and only then each side sees the other's details", async ({ browser, baseURL }) => {
  const order = await latest("one");
  expect(await (await ann.goto(at(baseURL, `/my-orders/${order.id}`)))!.text()).not.toContain(PAY);
  owner = await t.signIn(browser, "free", "OWNER", process.env.SHOTS_DIR ? 2 : 1);
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto("/market-orders", { waitUntil: "networkidle" });
  await owner.getByRole("link", { name: new RegExp(`Sapphire one ${t.run}`) }).click();
  await owner.waitForURL(`**/market-orders/${order.id}`);
  await owner.waitForLoadState("networkidle");
  const before = await owner.content();
  expect(before).toContain("Buyer ann");
  expect(before).toContain("United Kingdom");
  for (const secret of [ADDRESS, "447700900123", mailOf("ann")]) expect(before, "not yet").not.toContain(secret);
  await expect(owner.getByText(`Can I see a video? ${t.run}`)).toBeVisible();
  expect(await fits(owner)).toBe(true);
  await picture(owner, "shop-order-phone");

  const calls = recordServerActions(owner);
  await sayYes(owner, "");
  expect((await latest("one")).status, "the cost of delivery must be said").toBe("ASKED");
  await sayYes(owner);
  await expect(owner.getByRole("heading", { name: "Agreed: waiting for the money" })).toBeVisible();
  accept = calls.at(-1)!;
  await expect(owner.getByText(ADDRESS)).toBeVisible();
  expect(await owner.content(), "the email stays private").not.toContain(mailOf("ann"));
  expect((await piece("one")).status).toBe("RESERVED");

  const other = await visitor(browser);
  expect((await other.goto(at(baseURL, `/listing/${id.one}`)))!.status(), "nobody else can order it").toBe(404);
  expect((await other.goto(at(baseURL, `/buy/${id.one}`)))!.status()).toBe(404);
  await other.context().close();

  await owner.goto("/my-shop");
  await expect(owner.getByRole("heading", { name: "Kept for a buyer" })).toBeVisible();

  await ann.reload({ waitUntil: "networkidle" });
  await expect(ann.getByText(PAY)).toBeVisible();
  await expect(ann.getByText("USD 1,245.00")).toBeVisible();
  await picture(ann, "my-order-agreed-phone");
  await ann.getByRole("button", { name: "I have paid" }).click();
  await expect(ann.getByRole("heading", { name: "You said you have paid" })).toBeVisible();
  await expect(ann.getByText("Cancel this order"), "after paying it can't just be cancelled").toHaveCount(0);
});

test("paid, sent, arrived: a free shop's piece is then sold", async () => {
  const order = await latest("one");
  await owner.goto(`/market-orders/${order.id}`, { waitUntil: "networkidle" });
  await expect(owner.getByRole("heading", { name: "The buyer says they have paid" })).toBeVisible();
  await expect(owner.getByText("Record the sale"), "a free shop has no invoices").toHaveCount(0);
  await owner.getByRole("button", { name: "The money has arrived" }).click();
  await expect(owner.getByRole("heading", { name: "Paid: send it now" })).toBeVisible();
  await owner.getByLabel("Courier and tracking number").fill(`Courier 123 ${t.run}`);
  await owner.getByRole("button", { name: "I have sent it" }).click();
  await expect(owner.getByRole("heading", { name: "Sent", exact: true })).toBeVisible();
  expect(await piece("one")).toMatchObject({ status: "SOLD", quantity: 0 });

  await ann.reload({ waitUntil: "networkidle" });
  await expect(ann.getByText(`Courier 123 ${t.run}`).first()).toBeVisible();
  await ann.getByRole("button", { name: "It has arrived" }).click();
  await expect(ann.getByRole("heading", { name: "Done" })).toBeVisible();
  await ann.getByLabel("Write to the shop").fill(`Thank you ${t.run}`);
  await ann.getByRole("button", { name: "Send", exact: true }).click();
  await expect(ann.getByText(`Thank you ${t.run}`)).toBeVisible();
  await expect(ann.getByLabel("Write to the shop")).toHaveValue("");
  await owner.reload();
  await expect(owner.getByText(`Thank you ${t.run}`)).toBeVisible();
});

test("offer, another price, agreed; and a second buyer can't have it too", async ({ browser, baseURL }) => {
  await offer(ann, baseURL, "deal", "ann", "1,500");
  await expect(ann.getByText("That is the full price or more.").first()).toBeVisible();
  await ann.getByLabel("Your offer in USD").fill("900");
  await ann.getByRole("button", { name: "Send my offer" }).click();
  await ann.waitForURL(/new=1$/);
  const hers = await latest("deal");
  const ben = await visitor(browser);
  await offer(ben, baseURL, "deal", "ben", "950", true);
  await ben.waitForURL(/new=1$/);
  const his = await latest("deal");

  await owner.goto(`/market-orders/${hers.id}`, { waitUntil: "networkidle" });
  await owner.locator("summary", { hasText: "Name another price" }).click();
  const box = owner.locator("details", { hasText: "Name another price" });
  await expect(box.getByLabel("How the buyer pays you"), "remembered from the last order").toHaveValue(PAY);
  await box.getByLabel("Your price in USD, without delivery").fill("1100");
  await box.getByLabel(/What delivery to/).fill("0");
  await box.getByRole("button", { name: "Send my price" }).click();
  await expect(owner.getByRole("heading", { name: "Waiting for the buyer" })).toBeVisible();
  expect((await piece("deal")).status, "nothing is kept before both agree").toBe("IN_STOCK");

  await ann.reload({ waitUntil: "networkidle" });
  expect(await ann.content(), "no bank details before both agree").not.toContain(PAY);
  await picture(ann, "my-order-price-phone");
  await ann.getByRole("button", { name: "Agree, USD 1,100.00" }).click();
  await expect(ann.getByRole("heading", { name: "Agreed: it is kept for you" })).toBeVisible();
  expect((await piece("deal")).status).toBe("RESERVED");

  await owner.goto(`/market-orders/${his.id}`, { waitUntil: "networkidle" });
  await sayYes(owner);
  await expect(owner.getByText("This piece isn't free any more")).toBeVisible();
  expect((await latest("deal")).status).toBe("ASKED");

  // The buyer changes their mind before paying: it is for sale again, and the other one can have it.
  await ann.locator("summary", { hasText: "Cancel this order" }).click();
  await ann.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(ann.getByRole("heading", { name: "Cancelled" })).toBeVisible();
  expect((await piece("deal")).status).toBe("IN_STOCK");
  await owner.goto(`/market-orders/${hers.id}`);
  expect(await owner.content(), "the address goes with the agreement").not.toContain(ADDRESS);
  await owner.goto(`/market-orders/${his.id}`, { waitUntil: "networkidle" });
  await sayYes(owner);
  await expect(owner.getByRole("heading", { name: "Agreed: waiting for the money" })).toBeVisible();
  await owner.locator("summary", { hasText: "Cancel this order" }).click();
  await owner.getByLabel("Why? The buyer reads this").fill(`Damaged ${t.run}`);
  await owner.getByRole("button", { name: "Cancel the order" }).click();
  await expect(owner.getByRole("heading", { name: "Cancelled" })).toBeVisible();
  await ben.reload();
  await expect(ben.getByText(`Damaged ${t.run}`)).toBeVisible();
  await ben.context().close();
});

test("a hidden price stays hidden, and nobody buys at a price they didn't see", async ({ baseURL }) => {
  await ann.goto(at(baseURL, `/listing/${id.asked}`));
  await expect(ann.getByRole("link", { name: "Buy it" })).toHaveCount(0);
  await ann.goto(at(baseURL, `/buy/${id.asked}`), { waitUntil: "networkidle" });
  await expect(ann.getByRole("heading", { level: 1 })).toHaveText("Make an offer");
  expect(await ann.content()).not.toContain(String(HIDDEN_PRICE));
  await offer(ann, baseURL, "asked", "ann", "80000");
  await ann.waitForURL(/new=1$/);
  expect(await ann.content(), "not even when the offer is higher").not.toMatch(/73,?456/);

  await ann.goto(at(baseURL, `/buy/${id.pair}`), { waitUntil: "networkidle" });
  await db.inventoryItem.update({ where: { id: id.pair }, data: { sellingPrice: 1300 } });
  await fill(ann, "ann", false);
  await ann.getByRole("button", { name: "Place order, USD 1,200.00" }).click();
  await expect(ann.getByText("The shop has just changed the price to USD 1,300.00.")).toBeVisible();
  expect(await db.marketOrder.count({ where: { itemId: id.pair } })).toBe(0);
});

test("of two pieces, two can be promised and not a third", async ({ browser, baseURL }) => {
  const orders: string[] = [];
  for (const who of ["ann", "ben", "cat"]) {
    const page = who === "cat" ? await visitor(browser) : await signInAs(browser, baseURL, who);
    await offer(page, baseURL, "pair", who, "1000", who === "cat");
    await page.waitForURL(/new=1$/);
    orders.push((await latest("pair")).id);
    await page.context().close();
  }
  for (const [i, order] of orders.entries()) {
    await owner.goto(`/market-orders/${order}`, { waitUntil: "networkidle" });
    await sayYes(owner);
    await expect(owner.getByText(i < 2 ? "Agreed: waiting for the money" : "This piece isn't free any more")).toBeVisible();
    expect((await piece("pair")).status).toBe(i === 0 ? "IN_STOCK" : "RESERVED");
  }
  await owner.goto(`/market-orders/${orders[0]}`, { waitUntil: "networkidle" });
  await owner.getByRole("button", { name: "I have sent it" }).click();
  await expect(owner.getByRole("heading", { name: "Sent", exact: true })).toBeVisible();
  expect(await piece("pair"), "one gone, one still kept").toMatchObject({ status: "RESERVED", quantity: 1 });
});

test("nobody answered in time: closed for both, and it can be asked again", async ({ baseURL }) => {
  await offer(ann, baseURL, "late", "ann", "700");
  await ann.waitForURL(/new=1$/);
  const order = await latest("late");
  await owner.goto(`/market-orders/${order.id}`, { waitUntil: "networkidle" });
  await db.marketOrder.update({ where: { id: order.id }, data: { answerBy: new Date(Date.now() - 1000) } });
  await sayYes(owner);
  await expect(owner.getByRole("heading", { name: "Closed: no answer in time" })).toBeVisible();
  await expect(owner.getByRole("heading", { name: "Say yes" })).toHaveCount(0);
  expect((await latest("late")).status).toBe("ASKED");
  await ann.reload();
  await expect(ann.getByRole("heading", { name: "No answer in time" })).toBeVisible();
  for (const amount of ["710", "720"]) {
    await offer(ann, baseURL, "late", "ann", amount);
    await ann.waitForURL(/new=1$/);
    await db.marketOrder.update({ where: { id: (await latest("late")).id }, data: { answerBy: new Date(Date.now() - 1000) } });
  }
  await offer(ann, baseURL, "late", "ann", "730");
  await expect(ann.getByText("You have made 3 offers for this piece already.")).toBeVisible();
});

test("a business with the whole system writes the invoice from the order", async ({ browser, baseURL }) => {
  await ann.goto(at(baseURL, `/buy/${id.invoiced}`), { waitUntil: "networkidle" });
  await fill(ann, "ann", false);
  await ann.getByRole("button", { name: /^Place order/ }).click();
  await ann.waitForURL(/new=1$/);
  const order = await latest("invoiced");
  const page = await t.signIn(browser, "whole");
  await page.goto("/market-orders", { waitUntil: "networkidle" });
  await expect(page.locator("nav").getByText("Marketplace orders (1)").first()).toBeAttached();
  await page.goto(`/market-orders/${order.id}`, { waitUntil: "networkidle" });
  await sayYes(page);
  await page.getByRole("button", { name: "The money has arrived" }).click();
  await expect(page.getByRole("heading", { name: "Paid: send it now" })).toBeVisible();
  await page.getByRole("link", { name: "Record the sale" }).click();
  await page.waitForURL("**/sales/new?marketOrderId=*");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Buyer ann is saved as a customer with this sale.")).toBeVisible();
  await expect(page.getByLabel("Price each in USD")).toHaveValue("1200");
  await page.getByRole("button", { name: "Record sale" }).click();
  await page.waitForURL(/\/sales\/(?!new)[^/]+$/);
  const done = await latest("invoiced");
  expect(done.saleId).not.toBeNull();
  const sale = await db.sale.findUniqueOrThrow({ where: { id: done.saleId! }, include: { customer: true } });
  expect(sale).toMatchObject({ total: 1200, amountPaid: 1200, businessId: whole.id });
  expect(sale.customer!.name).toBe("Buyer ann");
  expect(await piece("invoiced")).toMatchObject({ status: "SOLD", quantity: 0 });

  // Sending it takes nothing out a second time; with an invoice it can't be cancelled; without it, the piece is kept again.
  await page.goto(`/market-orders/${order.id}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Open the invoice" })).toBeVisible();
  await page.locator("summary", { hasText: "Cancel this order" }).click();
  await page.getByLabel("Why? The buyer reads this").fill("No longer");
  await page.getByRole("button", { name: "Cancel the order" }).click();
  await expect(page.getByText("The invoice for this order is written already.")).toBeVisible();
  await page.goto(`/sales/new?marketOrderId=${order.id}`);
  await expect(page.getByText(`Marketplace order ${order.number}`), "one invoice per order").toHaveCount(0);
  await page.goto(`/market-orders/${order.id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "I have sent it" }).click();
  await expect(page.getByRole("heading", { name: "Sent", exact: true })).toBeVisible();
  expect(await piece("invoiced")).toMatchObject({ status: "SOLD", quantity: 0 });

  page.on("dialog", (d) => d.accept());
  await page.goto(`/sales/${done.saleId}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /delete|void/i }).first().click();
  await expect.poll(async () => (await latest("invoiced")).saleId).toBeNull();
  expect(await piece("invoiced")).toMatchObject({ status: "RESERVED", quantity: 1 });
});

test("other shops, other buyers, staff without the right and other addresses get nothing", async ({ browser, baseURL }) => {
  const mine = await latest("deal"); // ben's, cancelled
  const fresh = await latest("asked"); // ann's, open, at the free shop
  const other = await t.signIn(browser, "whole");
  expect((await other.goto(`/market-orders/${fresh.id}`))!.status(), "another shop's order").toBe(404);
  await other.goto("/market-orders");
  expect(await other.content()).not.toContain(`Sapphire asked ${t.run}`);
  const again = accept.body.replaceAll((await latest("one")).id, fresh.id);
  const replay = { ...accept, url: accept.url };
  await callAction(other, replay, again);
  expect((await latest("asked")).status, "another shop can't answer it").toBe("ASKED");

  const sales = await t.signIn(browser, "free", "SALES");
  for (const p of ["/market-orders", `/market-orders/${fresh.id}`]) {
    await sales.goto(p);
    await expect(sales.getByText(DENIED_TEXT), p).toBeVisible();
    expect(await sales.content()).not.toContain("Buyer ann");
  }
  await callAction(sales, replay, again);
  expect((await latest("asked")).status, "nor staff without the right").toBe("ASKED");
  await callAction(owner, replay, again);
  expect((await latest("asked")).status, "the same call from the owner does work").toBe("ACCEPTED");

  expect((await ann.goto(at(baseURL, `/my-orders/${mine.id}`)))!.status(), "another buyer's order").toBe(404);
  const stranger = await visitor(browser);
  await stranger.goto(at(baseURL, `/my-orders/${fresh.id}`));
  await expect(stranger).toHaveURL(/\/my-orders\/sign-in\?next=/);
  await stranger.goto(new URL("/market-orders", baseURL!).href);
  await expect(stranger).toHaveURL(/\/login/);

  // Only on the marketplace: not on a shop's own address, not on the system's.
  for (const p of [`/buy/${id.late}`, "/my-orders", "/my-orders/sign-in", "/my-orders/password"]) {
    expect((await stranger.goto(at(baseURL, p, free.slug)))!.status(), p).toBe(404);
    expect((await stranger.goto(new URL(p, baseURL!).href))!.status(), p).toBe(404);
  }
  await stranger.goto(at(baseURL, `/shop/MO-${t.run}-late`, free.slug));
  await expect(stranger.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(stranger.getByRole("link", { name: "Make an offer" })).toHaveCount(0);
  await stranger.context().close();
});

test("signing in and out, and a buyer is nobody in the business system", async ({ browser, baseURL }) => {
  const page = await visitor(browser);
  await page.goto(at(baseURL, "/my-orders/sign-in?next=https://example.com"), { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(mailOf("ann"));
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  const go = page.locator("main").getByRole("button", { name: "Sign in" });
  await go.click();
  await expect(page.getByText("That email and password don't belong together.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await go.click();
  await page.waitForURL(at(baseURL, "/my-orders"));
  await expect(page.getByRole("link", { name: new RegExp(`Sapphire one ${t.run}`) })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await picture(page, "my-orders-phone");
  await page.goto(at(baseURL, "/dashboard"));
  await expect(page, "no way into any business").toHaveURL(/\/login/);

  // A new password signs out every device.
  await db.marketBuyer.update({ where: { email: mailOf("ann") }, data: { passwordChangedAt: new Date(Date.now() + 5000) } });
  await page.goto(at(baseURL, "/my-orders"));
  await expect(page).toHaveURL(/\/sign-in/);
  await db.marketBuyer.update({ where: { email: mailOf("ann") }, data: { passwordChangedAt: new Date(0) } });
  await page.goto(at(baseURL, "/my-orders"), { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(at(baseURL, "/"));
  await page.goto(at(baseURL, "/my-orders"));
  await expect(page).toHaveURL(/\/sign-in/);

  // The same email again: signs in, never a second account.
  await offer(page, baseURL, "late", "ann", "500", true);
  await expect(page.getByText("You have an account with this email already.").first()).toBeVisible();
  await page.goto(at(baseURL, "/my-orders/password?key=not-a-key"));
  await expect(page.getByLabel(/New password for/)).toHaveCount(0);
  await page.context().close();
});
