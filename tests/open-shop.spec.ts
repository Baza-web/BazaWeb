import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Browser, type Page, type Route } from "@playwright/test";
import { loginAs } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * A stranger opens a free shop on the marketplace, puts a piece in it, and
 * buyers see it only after the platform owner says yes.
 *
 * Needs TENANT_SUBDOMAIN_SUFFIX=.localhost, GEMFLOW_HOME_HOST=gemlog.localhost and
 * PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>.
 */
const db = testDb();
const t = throwaway("oshop", db);
const NAME = `Oshop ${t.run}`; // its web address starts with the prefix the clean-up looks for
const SLUG = `oshop-${t.run}`;
const EMAIL = `seller.${t.run}@example.com`;
const PASSWORD = `Os!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const PHOTO = path.join(__dirname, "../public/market/share.jpg");
const PIECE = `Teal sapphire ${t.run}`;

test.describe.configure({ mode: "serial" });

const at = (baseURL: string | undefined, to: string, host = "gemlog.localhost") => `http://${host}:${new URL(baseURL!).port}${to}`;
const phone = async (browser: Browser) => (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 })).newPage();
const picture = async (page: Page, name: string) => {
  const dir = process.env.SHOTS_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const shopRow = () => db.business.findUniqueOrThrow({ where: { slug: SLUG } });
const piece = () => db.inventoryItem.findFirstOrThrow({ where: { name: PIECE } });

let seller: Page;
let platform: Page;
let decide: RecordedAction;
let photosFor: (page: Page) => Promise<unknown> = async () => {};
const files = new Set<string>();

async function remember() {
  const made = await db.business.findMany({ where: { slug: { startsWith: "oshop-" } }, select: { inventoryItems: { select: { images: true } } } });
  for (const b of made) for (const i of b.inventoryItems) for (const f of i.images) if (/^\/uploads\/inventory\/[\w-]+\.\w+$/.test(f)) files.add(f);
}

test.beforeAll(async ({ browser }) => {
  await t.removeAll();
  seller = await phone(browser);
  if (process.env.SHOTS_DIR) {
    // On the server nginx hands out /uploads; "next start" only knows files that were there when it started.
    const fromDisk = (route: Route) => route.fulfill({ path: path.join(__dirname, "../public", new URL(route.request().url()).pathname) });
    await seller.route("**/uploads/inventory/**", fromDisk);
    photosFor = (page) => page.route("**/uploads/inventory/**", fromDisk);
  }
  platform = await (await browser.newContext({ deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 })).newPage();
});

test.afterAll(async () => {
  await remember();
  await db.notification.deleteMany({ where: { link: "/platform-admin/shops", body: { contains: t.run } } });
  await t.removeAll();
  for (const f of files) fs.rmSync(path.join(__dirname, "../public", f), { force: true });
  await db.$disconnect();
});

test("the form is on the marketplace only, and one tap away from its front page", async ({ baseURL }) => {
  expect((await seller.goto(at(baseURL, "/open-shop", "localhost")))!.status()).toBe(404);
  expect((await seller.goto(at(baseURL, "/open-shop", `${SLUG}.localhost`)))!.status()).toBe(404);
  await seller.goto(at(baseURL, "/"), { waitUntil: "networkidle" });
  await seller.getByRole("link", { name: "Open a free shop" }).first().click();
  await expect(seller.getByRole("heading", { level: 1, name: "Open your shop, free" })).toBeVisible();
  expect(await fits(seller)).toBe(true);
});

test("what is wrong is said next to the box, and nothing typed is lost", async () => {
  await seller.waitForLoadState("networkidle");
  await picture(seller, "open-shop-phone");
  await seller.getByLabel("Name of your shop").fill(NAME);
  await seller.getByLabel("Your own name").fill("Test Seller");
  await seller.getByLabel("WhatsApp number").fill("077 123 4567");
  await seller.getByLabel("Email").fill(EMAIL);
  await seller.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await seller.getByLabel("Your currency").selectOption("USD");
  await seller.getByLabel("No, or not yet").check();
  await seller.getByLabel(/What I write about my pieces/).check();
  await seller.getByRole("button", { name: "Open my shop" }).click();
  await expect(seller.locator("#whatsapp-problem")).toContainText("isn't complete");
  await expect(seller.getByLabel("WhatsApp number")).toBeFocused();
  await expect(seller.getByLabel("Name of your shop")).toHaveValue(NAME);
  await expect(seller.getByLabel("Password", { exact: true })).toHaveValue(PASSWORD);
  expect(await db.business.count({ where: { slug: SLUG } })).toBe(0);
});

test("it opens at once, signed in, with a menu of its own, and nobody else can see it yet", async () => {
  await seller.getByLabel("WhatsApp number").fill("+94 77 123 4567");
  await seller.getByRole("button", { name: "Open my shop" }).click();
  await seller.waitForURL("**/my-shop");
  await expect(seller.getByRole("heading", { name: `Welcome, ${NAME}` })).toBeVisible();
  await expect(seller.getByText("0 of 20 pieces")).toBeVisible();
  const shop = await shopRow();
  expect(shop).toMatchObject({ plan: "FREE", tools: ["shop"], marketStatus: "WAITING", whatsappContactNumber: "94771234567", gemLicence: "No, or not yet", currency: "USD", storefrontEnabled: true });
  expect(await db.platformClient.count({ where: { businessId: shop.id } }), "a free shop is not a client yet").toBe(0);
  await expect.poll(() => db.notification.count({ where: { link: "/platform-admin/shops", body: { contains: NAME } } })).toBeGreaterThan(0);

  await seller.getByRole("button", { name: "Open menu" }).click();
  const menu = seller.locator("aside nav").first();
  await expect(menu.getByRole("link")).toHaveText(["My shop", "Certificates", "Settings", /^Marketplace/]);
  await seller.keyboard.press("Escape");
  // Everything else stays shut, whatever address is typed.
  for (const p of ["/inventory", "/sales", "/customers", "/accounting", "/reports"]) {
    await seller.goto(new URL(p, seller.url()).href);
    expect(new URL(seller.url()).pathname, p).toBe("/not-included");
  }
  for (const p of ["inventory", "customers", "sales"]) expect(await seller.evaluate(async (path) => (await fetch(path)).status, `/api/export/${p}`), p).toBe(401);
  await seller.goto(new URL("/dashboard", seller.url()).href);
  await seller.waitForURL("**/my-shop");
});

test("the first piece: photos first, and a stone's treatment must be said", async () => {
  await seller.getByRole("link", { name: "Add a piece" }).click();
  await seller.waitForURL("**/my-shop/new");
  await seller.waitForLoadState("networkidle");
  await seller.getByLabel("Name buyers see").fill(PIECE);
  await seller.getByLabel("Which stone").fill("Sapphire");
  await seller.getByLabel("Weight in carats").fill("2,35");
  await seller.getByLabel(/^Selling price \(/).fill("1200");
  const save = seller.getByRole("button", { name: "Put it in my shop" });
  await save.click();
  await expect(seller.locator("#treatment-problem")).toContainText("Not tested");
  await seller.locator("#piece-treatment").fill("Heated");
  await save.click();
  await expect(seller.locator("#photos-problem")).toContainText("at least one photo");

  const choose = seller.locator('input[type="file"][accept^="image"]');
  await choose.setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect(seller.getByText("One photo couldn't be opened.")).toBeVisible();
  // A photo as a phone makes it, with a hidden note inside it (where phones write the place).
  const jpeg = fs.readFileSync(PHOTO);
  const note = Buffer.from("Exif\0\0secret-place");
  const tagged = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, note.length + 2]), note, jpeg.subarray(2)]);
  await choose.setInputFiles([
    { name: "phone.jpg", mimeType: "image/jpeg", buffer: tagged },
    { name: "logo.png", mimeType: "image/png", buffer: fs.readFileSync(path.join(__dirname, "../public/icons/gemlog-180.png")) },
  ]);
  await expect(seller.getByAltText("Photo 2")).toBeVisible();
  await expect(seller.locator("#photos-problem"), "the reproach goes once it is put right").toBeHidden();
  await seller.getByRole("button", { name: "Show photo 2 first" }).click();
  await seller.getByRole("button", { name: "Show photo 2 first" }).click();
  await seller.getByRole("button", { name: "Take out photo 2" }).click();
  expect(await fits(seller)).toBe(true);
  await picture(seller, "add-piece-phone");
  await save.click();
  await seller.waitForURL("**/my-shop?done=added");
  await expect(seller.getByText("Added to your shop.")).toBeVisible();
  await expect(seller.getByText("One thing is missing: your business details")).toBeVisible();
  await picture(seller, "my-shop-waiting-phone");

  const item = await piece();
  expect(item).toMatchObject({ visibility: "PUBLIC", status: "IN_STOCK", quantity: 1, caratWeight: 2.35, treatment: "Heated", publicShowPrice: true, costPrice: 0 });
  expect(item.sellingPrice).toBe(1200);
  expect(item.images).toHaveLength(1);
  const saved = fs.readFileSync(path.join(__dirname, "../public", item.images[0]));
  expect(saved.subarray(0, 3).toString("hex"), "always a JPEG").toBe("ffd8ff");
  expect(saved.includes(Buffer.from("secret-place")), "nothing hidden from the camera").toBe(false);
  expect(await db.qRCode.count({ where: { businessId: item.businessId } }), "ready for stickers").toBeGreaterThan(0);
});

/** A complete form, not sent yet. */
async function fillPiece(page: Page, url: string, name: string) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.getByLabel("Name buyers see").fill(name);
  await page.getByLabel("Which stone").fill("Spinel");
  await page.locator("#piece-treatment").fill("Unheated");
  await page.getByLabel(/^Selling price \(/).fill("300");
  await page.locator('input[type="file"][accept^="image"]').setInputFiles(PHOTO);
  await expect(page.getByAltText("Photo 1")).toBeVisible();
  return page.getByRole("button", { name: "Put it in my shop" });
}

async function whatBuyersSee(browser: Browser, baseURL: string | undefined) {
  const page = await (await browser.newContext()).newPage();
  const item = await piece();
  await page.goto(at(baseURL, `/?q=${encodeURIComponent(PIECE)}`), { waitUntil: "networkidle" });
  const found = await page.locator("article").count();
  const listing = (await page.goto(at(baseURL, `/listing/${item.id}`)))!.status();
  const shop = (await page.goto(at(baseURL, `/shops/${SLUG}`)))!.status();
  await page.goto(at(baseURL, "/shop", `${SLUG}.localhost`), { waitUntil: "networkidle" });
  const own = await page.locator("article").count();
  await page.context().close();
  return { found, listing, shop, own };
}
const NOWHERE = { found: 0, listing: 404, shop: 404, own: 0 };

test("no yes before the business details are sent, and only the owner sends them", async ({ browser }) => {
  await loginAs(platform, "OWNER");
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("details").filter({ hasText: NAME });
  await card.getByRole("button", { name: "Yes, let buyers see it" }).click();
  await expect(card.getByText("hasn't sent its business details yet")).toBeVisible();
  expect((await shopRow()).marketStatus).toBe("WAITING");

  const calls = recordServerActions(seller);
  await seller.goto(new URL("/my-shop", seller.url()).href, { waitUntil: "networkidle" });
  await expect(seller.getByText("One thing is missing: your business details")).toBeVisible();
  const form = seller.locator("#business-details");
  await form.getByLabel("A registered business").check();
  await form.getByLabel("Registered name, or your full name").fill(`${NAME} (Pvt) Ltd`);
  await form.getByLabel("Address").fill("1 Test Road, Colombo 3");
  await form.getByLabel("Country").fill("Sri Lanka");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(seller.locator("#sellerRegNumber-problem")).toContainText("registration");
  await picture(seller, "business-details-phone");
  await form.getByLabel("Business registration number").fill("PV 00000");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form.getByText(/^Sent on /)).toBeVisible();
  await expect(seller.getByText("We are looking at your shop")).toBeVisible();
  const sent = await shopRow();
  expect(sent).toMatchObject({ sellerKind: "COMPANY", sellerRegNumber: "PV 00000", sellerCountry: "Sri Lanka", marketStatus: "WAITING" });
  expect(sent.sellerDetailsAt).not.toBeNull();

  // The same call by somebody who works there, and isn't the owner.
  await t.makeBusiness("staff", ["OWNER", "SALES"], { name: `Staff ${t.run}` });
  const sales = await t.signIn(browser, "staff", "SALES");
  await sales.goto("/inventory");
  const send = calls.at(-1)!;
  await callAction(sales, { ...send, url: new URL("/my-shop", sales.url()).href }, send.body);
  expect((await db.business.findFirstOrThrow({ where: { name: `Staff ${t.run}` } })).sellerDetailsAt).toBeNull();
  await sales.context().close();
});

test("buyers see it nowhere until the platform owner says yes", async ({ browser, baseURL }) => {
  expect(await whatBuyersSee(browser, baseURL)).toEqual(NOWHERE);
  await photosFor(platform);
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("details").filter({ hasText: NAME });
  await expect(card.getByRole("link", { name: "+94771234567" })).toHaveAttribute("href", "https://wa.me/94771234567");
  await expect(card.getByText(EMAIL)).toBeVisible();
  await expect(card.getByText(PIECE)).toBeVisible();
  await expect(card.getByText("PV 00000")).toBeVisible();
  await picture(platform, "shops-to-approve");
  const calls = recordServerActions(platform);

  await card.getByRole("button", { name: "Not yet" }).click();
  await expect(card.getByText("Write what is missing or wrong")).toBeVisible();
  await card.getByLabel(/What is missing or wrong/).fill("Please add a photo in daylight.");
  await card.getByRole("button", { name: "Not yet" }).click();
  await expect.poll(async () => (await shopRow()).marketStatus).toBe("HIDDEN");
  await seller.goto(new URL("/my-shop", seller.url()).href);
  await expect(seller.getByText("Please add a photo in daylight.")).toBeVisible();
  expect(await whatBuyersSee(browser, baseURL)).toEqual(NOWHERE);

  await platform.reload({ waitUntil: "networkidle" });
  await card.locator("summary").click();
  await card.getByRole("button", { name: "Yes, let buyers see it" }).click();
  await expect.poll(async () => (await shopRow()).marketStatus).toBe("APPROVED");
  decide = calls.at(-1)!;
  const approved = await shopRow();
  expect(approved.marketNote).toBeNull();
  await expect.poll(() => db.notification.count({ where: { businessId: approved.id, link: "/my-shop" } }), "the shop is told both times").toBe(2);
  const seen = await whatBuyersSee(browser, baseURL);
  expect(seen).toEqual({ found: 1, listing: 200, shop: 200, own: 1 });
  await seller.reload();
  await expect(seller.getByText("Buyers can see your shop")).toBeVisible();
  await expect(seller.getByRole("link", { name: "See it as buyers do" })).toHaveAttribute("href", new RegExp(`/shops/${SLUG}$`));
  await picture(seller, "my-shop-live-phone");
});

test("change, hide, show, sold, back", async ({ browser, baseURL }) => {
  await seller.getByRole("link", { name: "Change" }).click();
  await seller.waitForURL(/\/my-shop\/[^/]+$/);
  await seller.waitForLoadState("networkidle");
  const before = (await piece()).images;
  await seller.getByLabel(/^Selling price \(/).fill("1500");
  await seller.getByLabel("How many do you have?").fill("2");
  await seller.getByLabel(/Hide the price/).check();
  await seller.getByRole("button", { name: "Save changes" }).click();
  await seller.waitForURL("**/my-shop?done=changed");
  expect(await piece()).toMatchObject({ sellingPrice: 1500, quantity: 2, publicShowPrice: false, images: before });
  await expect(seller.getByText("Price on request")).toBeVisible();

  const tap = async (name: RegExp, done: string) => {
    await seller.getByRole("button", { name }).click();
    await seller.waitForURL(`**/my-shop?done=${done}`);
  };
  await tap(/^Hide/, "hide");
  expect((await whatBuyersSee(browser, baseURL)).listing).toBe(404);
  await tap(/^Show/, "show");
  expect((await whatBuyersSee(browser, baseURL)).listing).toBe(200);
  await tap(/^Sold one/, "sold-one");
  expect(await piece()).toMatchObject({ quantity: 1, status: "IN_STOCK" });
  await tap(/^Sold/, "sold");
  expect(await piece()).toMatchObject({ quantity: 0, status: "SOLD" });
  expect((await whatBuyersSee(browser, baseURL)).listing).toBe(404);
  await seller.getByText("Sold (1)").click();
  await tap(/^Put it back/, "back");
  expect(await piece()).toMatchObject({ quantity: 1, status: "IN_STOCK" });
});

test("twenty pieces and no more, also for a form opened before it was full", async () => {
  const shop = await shopRow();
  const branch = await db.branch.findFirstOrThrow({ where: { businessId: shop.id } });
  const save = await fillPiece(seller, new URL("/my-shop/new", seller.url()).href, `Too many ${t.run}`);
  await db.inventoryItem.createMany({
    data: Array.from({ length: 19 }, (_, i) => ({ businessId: shop.id, branchId: branch.id, sku: `OS-${t.run}-${i}`, name: `Filler ${i}`, category: "OTHER" as const, costPrice: 0, sellingPrice: 1, visibility: "SHOP" as const })),
  });
  await save.click();
  await expect(seller.locator("form").getByRole("alert")).toContainText("Your free shop is full: 20 pieces.");
  await seller.goto(new URL("/my-shop", seller.url()).href);
  await expect(seller.getByText("20 of 20 pieces")).toBeVisible();
  await expect(seller.getByRole("link", { name: "Add a piece" })).toHaveCount(0);
  expect(await db.inventoryItem.count({ where: { businessId: shop.id } })).toBe(20);
  await db.inventoryItem.deleteMany({ where: { businessId: shop.id, sku: { startsWith: "OS-" } } });
});

test("other roles, other shops and other platform users are refused", async ({ browser, baseURL }) => {
  const other = await t.makeBusiness("other", ["OWNER", "SALES"], { name: `Other ${t.run}` });
  await db.business.update({ where: { id: other.id }, data: { tools: ["shop"], plan: "FREE", marketStatus: "WAITING" } });
  const mine = await piece();
  const count = () => db.inventoryItem.count({ where: { businessId: other.id } });

  const sales = await t.signIn(browser, "other", "SALES");
  for (const p of ["/my-shop", "/my-shop/new", `/my-shop/${mine.id}`]) {
    await sales.goto(p);
    await expect(sales.getByText("Your role can't change the shop."), p).toBeVisible();
  }

  // A form opened while still allowed, sent after the role was taken away: the server refuses, not only the page.
  const owner = await t.signIn(browser, "other");
  const save = await fillPiece(owner, "/my-shop/new", `Not allowed ${t.run}`);
  await db.staff.update({ where: { id: other.staff.OWNER }, data: { role: "SALES" } });
  await save.click();
  await expect(owner.locator("form").getByRole("alert")).toBeVisible();
  expect(await count()).toBe(0);
  await db.staff.update({ where: { id: other.staff.OWNER }, data: { role: "OWNER" } });

  expect((await owner.goto(`/my-shop/${mine.id}`))!.status(), "another shop's piece").toBe(404);
  await owner.goto("/platform-admin/shops");
  await expect(owner.getByText("You don't have access to this page.")).toBeVisible();
  const id = (await shopRow()).id;
  expect(decide.body).toContain(id);
  await callAction(owner, decide, decide.body.replaceAll(id, other.id));
  expect((await db.business.findUniqueOrThrow({ where: { id: other.id } })).marketStatus, "nobody approves their own shop").toBe("WAITING");

  // A business with the whole system does this under Inventory, and strangers sign in first.
  await platform.goto("/my-shop");
  await expect(platform).toHaveURL(/\/inventory\/marketplace/);
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(new URL("/my-shop", baseURL!).href);
  await expect(stranger).toHaveURL(/\/login/);
});

test("closing the shop, and the same name or email twice", async ({ browser, baseURL }) => {
  await seller.goto(new URL("/my-shop", seller.url()).href, { waitUntil: "networkidle" });
  await seller.getByLabel(/My shop is open/).uncheck();
  await seller.getByRole("button", { name: "Save", exact: true }).click();
  await seller.waitForURL("**/my-shop?done=details");
  await expect(seller.getByText("Your shop is closed")).toBeVisible();
  expect(await whatBuyersSee(browser, baseURL)).toEqual(NOWHERE);
  // Someone who has a shop is taken to it.
  await seller.goto(at(baseURL, "/open-shop"));
  await expect(seller).toHaveURL(/\/my-shop$/);

  const again = await phone(browser);
  await again.goto(at(baseURL, "/open-shop"), { waitUntil: "networkidle" });
  const fill = async (name: string, email: string) => {
    await again.getByLabel("Name of your shop").fill(name);
    await again.getByLabel("Your own name").fill("Second Person");
    await again.getByLabel("WhatsApp number").fill("+66 81 234 5678");
    await again.getByLabel("Email").fill(email);
    await again.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await again.getByLabel("Your currency").selectOption("THB");
    await again.getByLabel("Not needed where I sell").check();
    await again.getByLabel(/What I write about my pieces/).check();
    await again.getByRole("button", { name: "Open my shop" }).click();
  };
  await fill(`${NAME}!`, `second.${t.run}@example.com`);
  await expect(again.locator("#shopName-problem")).toContainText("has this name already");
  await fill(`${NAME} two`, EMAIL.toUpperCase());
  await expect(again.locator("#email-problem")).toContainText("already a shop with this email");
  expect(await db.business.count({ where: { slug: { startsWith: SLUG } } })).toBe(1);
});

test("deleting a piece", async () => {
  await seller.goto(new URL(`/my-shop/${(await piece()).id}`, seller.url()).href, { waitUntil: "networkidle" });
  await remember();
  await seller.getByText("Delete this piece").click();
  await seller.getByRole("button", { name: "Yes, delete it" }).click();
  await seller.waitForURL("**/my-shop?done=deleted");
  expect(await db.inventoryItem.count({ where: { name: PIECE } })).toBe(0);
});
