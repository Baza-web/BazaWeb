import crypto from "node:crypto";
import { test, expect, type Browser, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { loginAs } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Trust on the marketplace: the checked seller, the promise about sending a
 * piece back, reviews, and "report this piece". And who must not be able to
 * give themselves any of it.
 *
 * Needs TENANT_SUBDOMAIN_SUFFIX=.localhost, GEMFLOW_HOME_HOST=gemlog.localhost and
 * PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>.
 */
const db = testDb();
const t = throwaway("mtrust", db);
const PASSWORD = `Mt!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const NAME = `Trust Shop ${t.run}`;
const mailOf = (who: string) => `mt-${who}.${t.run}@example.com`;
const id: Record<string, string> = {};
const order: Record<string, string> = {};
let shop: Awaited<ReturnType<typeof t.makeBusiness>>;
let other: Awaited<ReturnType<typeof t.makeBusiness>>;
let ann: Page;
let owner: Page;
let platform: Page;
let check: RecordedAction;
let off: RecordedAction;
let hide: RecordedAction;
let returns: RecordedAction;
let policies: RecordedAction;

test.describe.configure({ mode: "serial" });

const at = (baseURL: string | undefined, to: string, host = "gemlog") => `http://${host}.localhost:${new URL(baseURL!).port}${to}`;
const scale = process.env.SHOTS_DIR ? 2 : 1;
const visitor = async (browser: Browser) => (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: scale })).newPage();
const picture = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const shopRow = () => db.business.findUniqueOrThrow({ where: { id: shop.id } });

async function clean() {
  await t.removeAll();
  await db.marketBuyer.deleteMany({ where: { email: { startsWith: "mt-" }, orders: { none: {} } } });
}

async function buyerPage(browser: Browser, baseURL: string | undefined, who: string) {
  const page = await visitor(browser);
  await page.goto(at(baseURL, "/my-orders"), { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(mailOf(who));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/my-orders");
  return page;
}

test.beforeAll(async ({ browser }) => {
  await clean();
  shop = await t.makeBusiness("shop", ["OWNER", "SALES"], { name: NAME, currency: "USD" });
  other = await t.makeBusiness("other", ["OWNER"], { name: `Other Shop ${t.run}`, currency: "USD" });
  await db.business.update({ where: { id: shop.id }, data: { tools: ["shop"], plan: "FREE" } });
  for (const [key, more] of Object.entries({ one: { certification: "GIA 12345" }, two: {}, theirs: {} }) as [string, Partial<Prisma.InventoryItemUncheckedCreateInput>][]) {
    const b = key === "theirs" ? other : shop;
    id[key] = (await db.inventoryItem.create({ data: { businessId: b.id, branchId: b.branchId, sku: `MT-${t.run}-${key}`, name: `Spinel ${key} ${t.run}`, category: "LOOSE_STONE", costPrice: 100, sellingPrice: 900, visibility: "PUBLIC", images: ["/market/share.jpg"], caratWeight: 2, treatment: "Unheated", ...more } })).id;
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  // Cleo's number is the shop's own: the seller buying from themselves.
  for (const [who, phone] of [["ann", "447700900111"], ["cleo", "66800000000"]]) {
    const buyer = await db.marketBuyer.create({ data: { email: mailOf(who), name: `Secret Name ${who} ${t.run}`, phone, country: "United Kingdom", address: "1 Test Lane, Leeds", passwordHash, passwordChangedAt: new Date(0) } });
    for (const status of who === "ann" ? (["RECEIVED", "ASKED", "SENT"] as const) : (["RECEIVED"] as const)) {
      order[`${who}-${status}`] = (
        await db.marketOrder.create({
          data: { businessId: shop.id, buyerId: buyer.id, itemId: id.two, status, isOffer: false, itemName: `Spinel two ${t.run}`, itemSku: "x", amount: 912.34, currency: "USD", buyerName: buyer.name, buyerPhone: phone, buyerCountry: buyer.country, buyerAddress: buyer.address, answerBy: new Date(Date.now() + 86400000), acceptedAt: status === "ASKED" ? null : new Date(), sentAt: status === "ASKED" ? null : new Date(), receivedAt: status === "RECEIVED" ? new Date() : null, returnDays: 7, returnNote: `With its paper ${t.run}` },
        })
      ).id;
    }
  }
  platform = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
});

test.afterAll(async () => {
  await clean();
  await db.$disconnect();
});

test("before anything is checked or said, buyers read exactly that", async ({ browser, baseURL }) => {
  const page = await visitor(browser);
  await page.goto(at(baseURL, `/listing/${id.one}`));
  await expect(page.getByText("Checked seller")).toHaveCount(0);
  await expect(page.getByText("No reviews yet")).toBeVisible();
  await expect(page.getByText("This shop hasn't said whether it takes a piece back.")).toBeVisible();
  await expect(page.getByText("Lab report, says the seller")).toBeVisible();
  await expect(page.getByText("We haven't confirmed this report.")).toBeVisible();
  await page.context().close();
});

test("the owner ticks what they have seen: half is no badge, a new phone number ends it", async ({ browser, baseURL }) => {
  await loginAs(platform, "OWNER");
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("details.card").filter({ hasText: NAME });
  await card.locator("summary").first().click();
  const calls = recordServerActions(platform);
  const save = card.getByRole("button", { name: "Save what I have seen" });
  await card.getByLabel("I have seen the owner's ID or company papers").check();
  await save.click();
  await expect.poll(async () => (await shopRow()).marketChecks).toEqual(["IDENTITY"]);
  check = calls.at(-1)!;
  const buyer = await visitor(browser);
  await buyer.goto(at(baseURL, `/shops/${shop.slug}`));
  await expect(buyer.getByText("Checked seller")).toHaveCount(0);

  await platform.reload({ waitUntil: "networkidle" });
  await card.locator("summary").first().click();
  await card.getByLabel("I have spoken with them on their WhatsApp number").check();
  await save.click();
  await expect.poll(async () => (await shopRow()).marketChecks).toEqual(["IDENTITY", "CONTACT"]);
  expect((await shopRow()).marketCheckedByEmail).not.toBeNull();
  await expect.poll(() => db.notification.count({ where: { staffId: shop.staff.OWNER, title: "You are a checked seller now" } })).toBe(1);
  await picture(platform, "shops-checks");

  for (const p of [`/shops/${shop.slug}`, `/listing/${id.one}`]) {
    await buyer.goto(at(baseURL, p));
    await buyer.locator("summary", { hasText: "Checked seller" }).click();
    await expect(buyer.getByText("We have seen the owner's ID or company papers.")).toBeVisible();
    await expect(buyer.getByText("We haven't tested the pieces.")).toBeVisible();
    await expect(buyer.getByText("gem dealer's licence")).toHaveCount(0);
    expect(await fits(buyer), p).toBe(true);
  }

  owner = await t.signIn(browser, "shop", "OWNER", scale);
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto("/my-shop", { waitUntil: "networkidle" });
  const details = owner.locator("section", { has: owner.getByRole("heading", { name: "Shop details" }) });
  await details.getByRole("button", { name: "Save" }).click();
  await owner.waitForURL("**/my-shop?done=details");
  expect((await shopRow()).marketChecks, "the same number keeps it").toEqual(["IDENTITY", "CONTACT"]);
  await owner.goto("/my-shop", { waitUntil: "networkidle" });
  await owner.getByLabel("WhatsApp number buyers write to").fill("+66 81 234 5678");
  await details.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await shopRow()).marketChecks).toEqual(["IDENTITY"]);
  await buyer.goto(at(baseURL, `/listing/${id.one}`));
  await expect(buyer.getByText("Checked seller")).toHaveCount(0);

  // The owner's page still shows the old number: nobody has spoken on the new one.
  await save.click();
  await expect(card.getByText("The shop has just changed its WhatsApp number.")).toBeVisible();
  expect((await shopRow()).marketChecks).toEqual(["IDENTITY"]);
  await db.business.update({ where: { id: shop.id }, data: { marketChecks: ["IDENTITY", "CONTACT"], whatsappContactNumber: "66800000000" } });
  await buyer.context().close();
});

test("the promise about sending a piece back is read before buying, and stays with the order", async ({ browser, baseURL }) => {
  await owner.goto("/market-orders", { waitUntil: "networkidle" });
  await expect(owner.getByText("You haven't said yet, and buyers are told so.")).toBeVisible();
  const calls = recordServerActions(owner);
  await owner.getByLabel("How long they have").selectOption("14");
  await owner.getByLabel(/I pay for the parcel back/).check();
  await owner.getByLabel("Anything else buyers must know").fill(`Unworn only ${t.run}`);
  await owner.locator("#returns").getByRole("button", { name: "Save" }).click();
  await expect(owner.getByText(/Buyers read: “You can send it back within 14 days/)).toBeVisible();
  returns = calls.at(-1)!;
  expect(await fits(owner)).toBe(true);
  await picture(owner, "shop-returns-phone");

  ann = await buyerPage(browser, baseURL, "ann");
  await ann.goto(at(baseURL, `/buy/${id.one}`), { waitUntil: "networkidle" });
  await expect(ann.getByText("within 14 days of getting it")).toBeVisible();
  await expect(ann.getByText(`Unworn only ${t.run}`)).toBeVisible();
  await db.business.update({ where: { id: shop.id }, data: { returnDays: 0 } });
  await ann.getByRole("button", { name: /^Place order/ }).click();
  await expect(ann.getByText("The shop has just changed its policies.")).toBeVisible();
  expect(await db.marketOrder.count({ where: { itemId: id.one } })).toBe(0);
  await db.business.update({ where: { id: shop.id }, data: { returnDays: 14 } });
  await ann.goto(at(baseURL, `/buy/${id.one}`), { waitUntil: "networkidle" });
  await ann.getByRole("button", { name: /^Place order/ }).click();
  await ann.waitForURL(/new=1$/);
  await db.business.update({ where: { id: shop.id }, data: { returnDays: 0, returnNote: null } });
  await ann.reload();
  await expect(ann.getByText("within 14 days of getting it"), "what was promised stays promised").toBeVisible();
  await expect(ann.getByText(`Unworn only ${t.run}`)).toBeVisible();
  await db.business.update({ where: { id: shop.id }, data: { returnDays: 14 } });
});

test("a shop writes its own policies, buyers read them before ordering, and an order keeps them", async ({ browser, baseURL }) => {
  const buyer = await visitor(browser);
  await buyer.goto(at(baseURL, `/shops/${shop.slug}`));
  await expect(buyer.getByText("It hasn't said which ways it takes: ask before you order.")).toBeVisible();
  await expect(buyer.getByText("This shop hasn't written how it sends.")).toBeVisible();

  await owner.goto("/my-shop", { waitUntil: "networkidle" });
  await owner.getByRole("link", { name: "your shop's policies" }).click();
  await owner.waitForURL("**/market-orders#policies");
  await owner.waitForLoadState("networkidle");
  const form = owner.locator("#policies");
  const save = form.getByRole("button", { name: "Save" });
  await save.click();
  await expect(form.getByText("Tick at least one way.").first()).toBeVisible();
  await form.getByLabel("Bank transfer").check();
  await form.getByLabel("Wise").check();
  await form.getByLabel("How you send").fill(`Insured courier ${t.run}\nCustoms is yours.`);
  await form.getByLabel("Your own terms and conditions").fill(`No swaps ${t.run} <a href="https://example.com">x</a>`);
  const calls = recordServerActions(owner);
  await save.click();
  await expect.poll(async () => (await shopRow()).payWays).toEqual(["BANK", "WISE"]);
  policies = calls.at(-1)!;
  expect(await db.staffActivityLog.count({ where: { businessId: shop.id, action: "SHOP_POLICIES_CHANGED" } })).toBe(1);
  expect(await fits(owner)).toBe(true);
  await picture(owner, "shop-policies-form");

  for (const p of [`/shops/${shop.slug}`, `/listing/${id.one}`]) {
    await buyer.goto(at(baseURL, p), { waitUntil: "networkidle" });
    await buyer.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    await expect(buyer.getByText("It takes: Bank transfer; Wise.")).toBeVisible();
    await expect(buyer.getByText(`Insured courier ${t.run}`)).toBeVisible();
    await expect(buyer.getByText(`No swaps ${t.run} <a href="https://example.com">x</a>`), "words, never a link").toBeVisible();
    await expect(buyer.getByText("They can't take away a right the law gives you")).toBeVisible();
    expect(await fits(buyer), p).toBe(true);
    await picture(buyer, `policies-${p.split("/")[1]}`);
  }
  await buyer.context().close();

  // Read, changed meanwhile, read again, ordered.
  const again = await db.inventoryItem.create({ data: { businessId: shop.id, branchId: shop.branchId, sku: `MT-${t.run}-three`, name: `Spinel three ${t.run}`, category: "LOOSE_STONE", costPrice: 100, sellingPrice: 900, visibility: "PUBLIC" } });
  await ann.goto(at(baseURL, `/buy/${again.id}`), { waitUntil: "networkidle" });
  await expect(ann.getByText(`No swaps ${t.run}`)).toBeVisible();
  await picture(ann, "policies-buy");
  await db.business.update({ where: { id: shop.id }, data: { deliveryPolicy: `Pigeon ${t.run}` } });
  await ann.getByRole("button", { name: /^Place order/ }).click();
  await expect(ann.getByText("The shop has just changed its policies.")).toBeVisible();
  expect(await db.marketOrder.count({ where: { itemId: again.id } })).toBe(0);
  await ann.goto(at(baseURL, `/buy/${again.id}`), { waitUntil: "networkidle" });
  await expect(ann.getByText(`Pigeon ${t.run}`)).toBeVisible();
  await ann.getByRole("button", { name: /^Place order/ }).click();
  await ann.waitForURL(/new=1$/);
  await db.business.update({ where: { id: shop.id }, data: { deliveryPolicy: null, shopTerms: null } });
  await ann.reload();
  await ann.locator("summary", { hasText: "What the shop said about sending" }).click();
  await expect(ann.getByText(`Pigeon ${t.run}`), "what was said stays with the order").toBeVisible();
  await expect(ann.getByText(`No swaps ${t.run}`)).toBeVisible();
  const made = await db.marketOrder.findFirstOrThrow({ where: { itemId: again.id } });
  await owner.goto(`/market-orders/${made.id}`);
  await expect(owner.getByText(`Pigeon ${t.run}`)).toBeVisible();
  await db.marketOrder.delete({ where: { id: made.id } });
  await db.inventoryItem.delete({ where: { id: again.id } });
});

test("only somebody who has the piece reviews it, and never their own shop", async ({ browser, baseURL }) => {
  for (const key of ["ann-ASKED", "ann-SENT"]) {
    await ann.goto(at(baseURL, `/my-orders/${order[key]}`));
    await expect(ann.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(ann.getByText("How was it?"), key).toHaveCount(0);
  }
  const cleo = await buyerPage(browser, baseURL, "cleo");
  await cleo.goto(at(baseURL, `/my-orders/${order["cleo-RECEIVED"]}`), { waitUntil: "networkidle" });
  await cleo.getByLabel("Very good").check();
  await cleo.getByRole("button", { name: "Send my review" }).click();
  await expect(cleo.getByText("This is your own shop, so you can't review it.")).toBeVisible();
  expect(await db.marketReview.count({ where: { businessId: shop.id } })).toBe(0);
  await cleo.context().close();

  await ann.goto(at(baseURL, `/my-orders/${order["ann-RECEIVED"]}`), { waitUntil: "networkidle" });
  await expect(ann.getByText(/^You can ask until/)).toBeVisible();
  const send = ann.getByRole("button", { name: "Send my review" });
  await send.click();
  await expect(ann.getByText("Choose how it was.").first()).toBeVisible();
  await ann.getByLabel("Good", { exact: true }).check();
  await ann.getByLabel("In your words, if you like").fill(`Lovely colour ${t.run} <b>x</b>`);
  expect(await fits(ann)).toBe(true);
  await picture(ann, "review-form-phone");
  await send.click();
  await expect(ann.getByRole("heading", { name: "Your review" })).toBeVisible();
  await expect.poll(() => db.notification.count({ where: { staffId: shop.staff.OWNER, title: "The buyer left a review" } })).toBe(1);

  // Changed, not written twice.
  await ann.locator("summary", { hasText: "Change it" }).click();
  await ann.getByLabel("Very good").check();
  await ann.locator("#review").getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await db.marketReview.findMany({ where: { businessId: shop.id } })).map((r) => r.stars)).toEqual([5]);
  await expect(ann.locator("#review > div").getByText("Very good")).toBeVisible();
});

test("the shop answers, buyers read both, and never who it was or what it cost", async ({ browser, baseURL }) => {
  await owner.goto("/market-orders", { waitUntil: "networkidle" });
  await expect(owner.getByText("5.0 of 5, from 1 review")).toBeVisible();
  await owner.getByRole("link", { name: new RegExp(`Lovely colour ${t.run}`) }).click();
  await owner.waitForURL(`**/market-orders/${order["ann-RECEIVED"]}#review`);
  await owner.waitForLoadState("networkidle");
  await owner.getByLabel(/^Your answer/).fill(`Thank you ${t.run}`);
  await owner.getByRole("button", { name: "Answer it" }).click();
  await expect(owner.getByRole("button", { name: "Change my answer" })).toBeVisible();
  await picture(owner, "shop-review-phone");

  const buyer = await visitor(browser);
  await buyer.goto(at(baseURL, `/shops/${shop.slug}`), { waitUntil: "networkidle" });
  await expect(buyer.getByText(`Lovely colour ${t.run} <b>x</b>`)).toBeVisible();
  await expect(buyer.getByText(`Thank you ${t.run}`)).toBeVisible();
  await expect(buyer.getByText("A buyer from United Kingdom")).toBeVisible();
  const page = await buyer.content();
  for (const secret of ["Secret Name", mailOf("ann"), "447700900111", "912.34", "Leeds"]) expect(page, secret).not.toContain(secret);
  expect(await fits(buyer)).toBe(true);
  await buyer.locator("summary", { hasText: "Checked seller" }).click();
  await picture(buyer, "shop-page-phone");
  await buyer.goto(at(baseURL, `/listing/${id.one}`), { waitUntil: "networkidle" });
  await expect(buyer.getByText("5.0 of 5, from 1 review")).toHaveCount(2); // by the price, and by the seller
  await picture(buyer, "listing-trust-phone");
  await buyer.goto(at(baseURL, "/?all=1"));
  await expect(buyer.locator("article", { hasText: `Spinel one ${t.run}` }).getByText("Checked seller")).toBeVisible();

  // Hidden by the platform owner: gone from the page and from the average.
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("details.card").filter({ hasText: NAME });
  await card.locator("summary").first().click();
  await card.locator("summary", { hasText: "Reviews (1)" }).click();
  const calls = recordServerActions(platform);
  await card.getByRole("button", { name: "Hide this review" }).click();
  await expect.poll(async () => (await db.marketReview.findFirstOrThrow({ where: { businessId: shop.id } })).hiddenAt).not.toBeNull();
  hide = calls.at(-1)!;
  await buyer.goto(at(baseURL, `/shops/${shop.slug}`));
  await expect(buyer.getByText(`Lovely colour ${t.run}`)).toHaveCount(0);
  await expect(buyer.getByText("No reviews yet")).toBeVisible();
  await db.marketReview.updateMany({ where: { businessId: shop.id }, data: { hiddenAt: null } });
  await buyer.context().close();
});

test("anybody reports a piece; the owner takes it off everywhere; the shop can't put it back", async ({ browser, baseURL }) => {
  const buyer = await visitor(browser);
  await buyer.goto(at(baseURL, `/listing/${id.one}`), { waitUntil: "networkidle" });
  await buyer.getByRole("link", { name: "Something wrong? Report this piece" }).click();
  await buyer.waitForURL(`**/listing/${id.one}/report`);
  await buyer.waitForLoadState("networkidle");
  const send = buyer.getByRole("button", { name: "Send the report" });
  await send.click();
  await expect(buyer.getByText("Choose what is wrong.").first()).toBeVisible();
  await buyer.getByLabel(/It isn't what the seller says/).check();
  await buyer.getByLabel("What did you see? How do you know?").fill(`Looks heated ${t.run}`);
  await buyer.getByLabel("Your email, if we may ask you something").fill("not an email");
  await send.click();
  expect(await db.marketReport.count({ where: { businessId: shop.id } })).toBe(0);
  await buyer.getByLabel("Your email, if we may ask you something").fill(mailOf("finder"));
  expect(await fits(buyer)).toBe(true);
  await picture(buyer, "report-phone");
  await send.click();
  await expect(buyer.getByRole("heading", { name: "Thank you. We have it." })).toBeVisible();
  await expect.poll(() => db.notification.count({ where: { link: "/platform-admin/shops", body: { contains: NAME } } }), "the platform owner is told").toBeGreaterThan(0);

  await owner.goto("/market-orders");
  expect(await owner.content(), "the shop never learns of it").not.toContain(`Looks heated ${t.run}`);

  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const report = platform.locator("article", { hasText: `Spinel one ${t.run}` });
  await expect(report.getByText(`Looks heated ${t.run}`)).toBeVisible();
  await expect(report.getByText(mailOf("finder"))).toBeVisible();
  await picture(platform, "reported-piece");
  const calls = recordServerActions(platform);
  await report.getByRole("button", { name: "Take the piece off" }).click();
  await expect(report.getByText("Write what is wrong")).toBeVisible();
  await report.getByLabel(/What is wrong/).fill(`Please show the lab report ${t.run}`);
  await report.getByRole("button", { name: "Take the piece off" }).click();
  await expect(report).toHaveCount(0);
  off = calls.at(-1)!;

  for (const [p, host] of [[`/listing/${id.one}`, "gemlog"], [`/buy/${id.one}`, "gemlog"], [`/listing/${id.one}/report`, "gemlog"], [`/shop/MT-${t.run}-one`, shop.slug]]) {
    expect((await buyer.goto(at(baseURL, p, host)))!.status(), p).toBe(404);
  }
  await owner.goto("/my-shop", { waitUntil: "networkidle" });
  await expect(owner.getByText(`We took it off the marketplace: Please show the lab report ${t.run}`)).toBeVisible();
  for (const press of ["Hide", "Show"]) {
    await owner.locator("li", { hasText: `Spinel one ${t.run}` }).getByRole("button", { name: new RegExp(`^${press}`) }).click();
    await owner.waitForURL(`**done=${press === "Hide" ? "hide" : "show"}**`);
    await owner.goto("/my-shop", { waitUntil: "networkidle" });
  }
  expect((await buyer.goto(at(baseURL, `/listing/${id.one}`)))!.status(), "showing it again doesn't help").toBe(404);
  // The order from before can't be agreed either.
  const waiting = await db.marketOrder.findFirstOrThrow({ where: { itemId: id.one } });
  await owner.goto(`/market-orders/${waiting.id}`, { waitUntil: "networkidle" });
  const box = owner.locator("section", { has: owner.getByRole("heading", { name: "Say yes" }) });
  await box.getByLabel(/What delivery to/).fill("10");
  await box.getByLabel("How the buyer pays you").fill("Test Bank, account 1");
  await box.getByRole("button", { name: /^Yes, sell it/ }).click();
  await expect(owner.getByText("This piece isn't free any more")).toBeVisible();

  await platform.reload({ waitUntil: "networkidle" });
  const card = platform.locator("details.card").filter({ hasText: NAME });
  await card.locator("summary").first().click();
  await card.getByRole("button", { name: "Put it back" }).click();
  await expect.poll(async () => (await db.inventoryItem.findUniqueOrThrow({ where: { id: id.one } })).marketBlockedNote).toBeNull();
  expect((await buyer.goto(at(baseURL, `/listing/${id.one}`)))!.status()).toBe(200);
  await buyer.context().close();
});

test("nobody gives themselves a badge, hides a review or takes off another shop's piece", async ({ browser, baseURL }) => {
  const them = await t.signIn(browser, "other");
  await them.goto("/platform-admin/shops");
  await expect(them.getByText("You don't have access to this page.")).toBeVisible();
  const review = await db.marketReview.findFirstOrThrow({ where: { businessId: shop.id } });
  await callAction(them, check, check.body.replaceAll(shop.id, other.id));
  expect((await db.business.findUniqueOrThrow({ where: { id: other.id } })).marketChecks, "their own badge").toEqual([]);
  expect(off.body).toContain(id.one);
  await callAction(them, off, off.body);
  expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: id.one } })).marketBlockedNote).toBeNull();
  expect(hide.body).toContain(review.id);
  await callAction(owner, hide, hide.body);
  expect((await db.marketReview.findUniqueOrThrow({ where: { id: review.id } })).hiddenAt, "a shop hides its bad review").toBeNull();

  // Another shop sees none of it, and staff without the right change nothing.
  await them.goto("/market-orders");
  expect(await them.content()).not.toContain(`Lovely colour ${t.run}`);
  expect((await them.goto(`/market-orders/${order["ann-RECEIVED"]}`))!.status()).toBe(404);
  const sales = await t.signIn(browser, "shop", "SALES");
  await sales.goto("/market-orders");
  await expect(sales.getByText("You don't have access to this page.")).toBeVisible();
  await db.business.update({ where: { id: shop.id }, data: { returnDays: 3 } });
  await callAction(sales, returns, returns.body);
  expect((await shopRow()).returnDays, "sales staff").toBe(3);
  await callAction(owner, returns, returns.body);
  expect((await shopRow()).returnDays, "the same call from the owner does work").toBe(14);
  await callAction(sales, policies, policies.body);
  expect((await shopRow()).deliveryPolicy, "sales staff write no policies").toBeNull();
  await callAction(owner, policies, policies.body);
  expect((await shopRow()).deliveryPolicy, "the owner does").toContain("Insured courier");

  // Reporting exists on the marketplace only.
  const page = await visitor(browser);
  for (const url of [at(baseURL, `/listing/${id.two}/report`, shop.slug), new URL(`/listing/${id.two}/report`, baseURL!).href]) expect((await page.goto(url))!.status(), url).toBe(404);
  await page.context().close();
});
