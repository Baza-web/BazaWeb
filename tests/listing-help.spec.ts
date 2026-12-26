import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { loginAs } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * The listing helper: a new background made in the browser, words the AI
 * wrote with everything the seller never said taken out, stones counted once,
 * and an order that charges nobody. And who must not get any of it.
 *
 * Needs PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>, scripts/fake-ai.mjs on
 * 4640 and an app started with ANTHROPIC_API_KEY=local
 * ANTHROPIC_BASE_URL=http://127.0.0.1:4640. STONE_PHOTO=<a real photo> uses
 * that one instead of the drawn stone.
 */
const db = testDb();
const t = throwaway("lhelp", db);
let shop: Awaited<ReturnType<typeof t.makeBusiness>>;
let whole: Awaited<ReturnType<typeof t.makeBusiness>>;
let other: Awaited<ReturnType<typeof t.makeBusiness>>;
let seller: Page;
let platform: Page;
let order: RecordedAction;
let add: RecordedAction;
let count: RecordedAction;
let words: RecordedAction;
let photo: { name: string; mimeType: string; buffer: Buffer };
const files = new Set<string>();
const BLOCKED = ["MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const;

test.describe.configure({ mode: "serial" });

const row = (id: string) => db.business.findUniqueOrThrow({ where: { id } });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const scale = process.env.SHOTS_DIR ? 2 : 1;
const phone = { width: 390, height: 844 };
const picture = async (page: Page, name: string, fullPage = true) => {
  expect(await fits(page), name).toBe(true);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage });
};
const makeItem = (b: typeof shop, key: string, more = {}) =>
  db.inventoryItem.create({ data: { businessId: b.id, branchId: b.branchId, sku: `LH-${t.run}-${key}`, name: `Helped ${key} ${t.run}`, category: "LOOSE_STONE", gemstoneType: "Sapphire", color: "Blue", caratWeight: 2.35, treatment: "Heated", costPrice: 10, sellingPrice: 100, visibility: "PUBLIC", images: ["/market/share.jpg"], ...more } });

/** A blue oval on a grey table: enough for the cutter, and nobody's photo. */
const drawnStone = (page: Page) =>
  page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 900 });
    const p = c.getContext("2d")!;
    const table = p.createLinearGradient(0, 0, 1200, 900);
    table.addColorStop(0, "#d9d6d0");
    table.addColorStop(1, "#b9b4ab");
    p.fillStyle = table;
    p.fillRect(0, 0, 1200, 900);
    for (let i = 0; i < 24; i++) {
      p.beginPath();
      p.moveTo(600, 450);
      p.ellipse(600, 450, 260, 200, 0, (i * Math.PI) / 12, ((i + 1) * Math.PI) / 12);
      p.fillStyle = i % 2 ? "#1c3f9e" : "#3a67d6";
      p.fill();
    }
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });

test.beforeAll(async ({ browser }) => {
  await t.removeAll();
  shop = await t.makeBusiness("shop", ["OWNER", "ADMIN", "SALES"], { name: `Lhelp Shop ${t.run}`, currency: "USD" });
  whole = await t.makeBusiness("whole", ["OWNER", "ADMIN", ...BLOCKED], { name: `Lhelp Whole ${t.run}`, currency: "USD" });
  other = await t.makeBusiness("other", ["OWNER"], { name: `Lhelp Other ${t.run}`, currency: "USD" });
  await db.business.updateMany({ where: { id: { in: [shop.id, other.id] } }, data: { tools: ["shop"], plan: "FREE", grantedFree: false, marketStatus: "WAITING" } });
  await db.business.update({ where: { id: whole.id }, data: { plan: "STARTER", grantedFree: false, marketStatus: "APPROVED" } });
  seller = await t.signIn(browser, "shop", "OWNER", scale);
  await seller.setViewportSize(phone);
  // On the server nginx hands out /uploads; "next start" only knows files that were there when it started.
  await seller.context().route("**/uploads/inventory/**", (route) => route.fulfill({ path: path.join(__dirname, "../public", new URL(route.request().url()).pathname) }));
  platform = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
  await loginAs(platform, "OWNER");
  photo = { name: "stone.jpg", mimeType: "image/jpeg", buffer: process.env.STONE_PHOTO ? fs.readFileSync(process.env.STONE_PHOTO) : Buffer.from(await drawnStone(platform), "base64") };
});

test.afterAll(async () => {
  for (const i of await db.inventoryItem.findMany({ where: { businessId: { in: [shop.id, whole.id, other.id] } }, select: { images: true } })) for (const f of i.images) if (/^\/uploads\/inventory\/[\w-]+\.\w+$/.test(f)) files.add(f);
  await db.notification.deleteMany({ where: { link: { startsWith: "/platform-admin/shops" }, body: { contains: t.run } } });
  await t.removeAll();
  for (const f of files) fs.rmSync(path.join(__dirname, "../public", f), { force: true });
  await db.$disconnect();
});

/** The three free ones, used up. */
const useGift = (businessId: string) => db.listingHelp.createMany({ data: [1, 2, 3].map((n) => ({ businessId, key: `gift-${n}`, month: "2026-01", source: "GIFT" })) });

test("a free shop has three to try; after that it lists by hand, and its owner can order once it is approved", async () => {
  await seller.goto("/my-shop/new");
  await expect(seller.getByText("3 free stones left to try")).toBeVisible();
  await expect(seller.getByRole("button", { name: "Write it for me" })).toBeVisible();
  await t.shot(seller, "gift", 390, 844);
  await useGift(shop.id);
  await seller.goto("/my-shop/new");
  await expect(seller.getByText("The owner can order them once the shop is approved.")).toBeVisible();
  await expect(seller.getByRole("button", { name: "Write it for me" })).toHaveCount(0);
  await expect(seller.getByLabel("Name buyers see")).toBeEditable();
  await db.business.update({ where: { id: shop.id }, data: { marketStatus: "APPROVED" } });
  await seller.reload({ waitUntil: "networkidle" });
  await seller.locator('input[type="file"][accept^="image"]').setInputFiles(photo);
  await expect(seller.getByRole("button", { name: "Take out photo 1" })).toBeVisible();
  await expect(seller.getByRole("button", { name: "New background for photo 1" })).toHaveCount(0);
  const calls = recordServerActions(seller);
  await seller.getByRole("button", { name: "Order 100 stones for $9" }).click();
  await expect(seller.getByText("You ordered 100 stones.")).toBeVisible();
  order = calls[0];
  expect((await row(shop.id)).helpAskedAt).not.toBeNull();
  expect((await row(shop.id)).helpExtra).toBe(0);
  await expect.poll(() => db.notification.count({ where: { title: "A shop wants more listing help", body: { contains: t.run } } })).toBeGreaterThan(0);
});

test("the platform owner adds the stones when they are paid, once however often it is pressed", async ({ browser }) => {
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("#more-stones article", { hasText: `Lhelp Shop ${t.run}` });
  await expect(card).toContainText("100 stones, $9");
  const calls = recordServerActions(platform);
  await card.getByRole("button", { name: "Paid, add 100 stones" }).click();
  await expect(card).toHaveCount(0);
  add = calls[0];
  expect((await row(shop.id)).helpExtra).toBe(100);
  await callAction(platform, add, add.body);
  expect((await row(shop.id)).helpExtra).toBe(100);
  // Asked again, and pressed by the shop itself: nobody gives themselves stones.
  const { helpAskedAt } = await db.business.update({ where: { id: shop.id }, data: { helpAskedAt: new Date() } });
  const page = await t.signIn(browser, "shop", "OWNER");
  await callAction(page, add, add.body.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/, helpAskedAt!.toISOString()));
  expect(await row(shop.id)).toMatchObject({ helpExtra: 100 });
  await db.business.update({ where: { id: shop.id }, data: { helpAskedAt: null } });
  const admin = await t.signIn(browser, "shop", "ADMIN");
  await callAction(admin, order, order.body);
  expect((await row(shop.id)).helpAskedAt).toBeNull();
});

test("a new background: the piece is cut out here, and the seller's own photo stays", async () => {
  test.setTimeout(120_000);
  await seller.reload({ waitUntil: "networkidle" });
  await seller.locator('input[type="file"][accept^="image"]').setInputFiles(photo);
  const calls = recordServerActions(seller);
  await seller.getByRole("button", { name: "New background for photo 1" }).click();
  const editor = seller.getByRole("dialog", { name: "New background" });
  await expect(editor.getByRole("button", { name: "Use this photo" })).toBeVisible({ timeout: 90_000 });
  expect(calls).toHaveLength(1);
  count = calls[0];
  expect((await row(shop.id)).helpExtra).toBe(99);
  await editor.getByRole("button", { name: "Blue velvet" }).click();
  await expect(editor.getByRole("img", { name: "The piece on blue velvet" })).toBeVisible();
  await seller.waitForTimeout(400);
  await picture(seller, "helper-background", false);

  // Only the background changed: the middle of the piece has the photo's own colours, the corner has the velvet.
  const seen = await editor.locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const at = (x: number, y: number) => [...c.getContext("2d")!.getImageData(x, y, 1, 1).data.slice(0, 3)];
    return { corner: at(12, 12), middle: at(582, 463) }; // inside one facet
  });
  if (!process.env.STONE_PHOTO) {
    expect(seen.corner[0]).toBeLessThan(80);
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 12);
    expect(near(seen.middle, [58, 103, 214]), String(seen.middle)).toBe(true);
  }
  for (const [tab, name] of [["Adjust", "light"], ["Edge", "brush"], ["Sizes", "sizes"]]) {
    await editor.getByRole("tab", { name: tab }).click();
    await picture(seller, `helper-${name}`, false);
  }
  const [saved] = await Promise.all([seller.waitForEvent("download"), editor.getByRole("button", { name: /Story or status/ }).click()]);
  expect(saved.suggestedFilename()).toBe("gemlog-story.jpg");

  // Rub something out, and take it back.
  await editor.getByRole("tab", { name: "Edge" }).click();
  const canvas = editor.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const middle = () => canvas.evaluate((c: HTMLCanvasElement) => [...c.getContext("2d")!.getImageData(450, 450, 1, 1).data.slice(0, 3)].join());
  const before = await middle();
  await seller.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2);
  await seller.mouse.down();
  await seller.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2, { steps: 4 });
  await seller.mouse.up();
  await expect.poll(middle).not.toBe(before);
  await editor.getByRole("button", { name: "Undo" }).click();
  await expect.poll(middle).toBe(before);

  await editor.getByRole("button", { name: "Use this photo" }).click();
  await expect(editor).toBeHidden();
  await expect(seller.getByRole("button", { name: /^Take out photo/ })).toHaveCount(2);
  await expect(seller.locator('input[name="photo"]')).toHaveCount(2);
});

test("the words say only what the seller said, and the same stone is counted once", async () => {
  await seller.getByLabel("Which stone").fill("Sapphire");
  await seller.getByLabel("Colour").fill("Cornflower blue");
  await seller.getByLabel("Name buyers see").fill("my blue one");
  const calls = recordServerActions(seller);
  await seller.getByRole("button", { name: "Write it for me" }).click();
  await expect(seller.getByText("Written. Read it, and change what you like.")).toBeVisible();
  words = calls[0];
  await expect(seller.getByLabel("Name buyers see")).toHaveValue("The cornflower blue sapphire");
  // "Unheated" and "Kashmir" were in the answer; the seller never said them. The photo did arrive.
  await expect(seller.getByLabel("More about it")).toHaveValue("A cornflower blue sapphire with an even colour in the photo. Ask for more photos.");
  await expect(seller.getByText("Is the stone treated?")).toBeVisible();
  await expect(seller.getByText("This stone is counted. Trying again is free. 99 stones left.")).toBeVisible();
  await seller.locator('[aria-labelledby="piece-words"]').scrollIntoViewIfNeeded();
  await picture(seller, "helper-words");
  await seller.getByRole("button", { name: "Put my own words back" }).click();
  await expect(seller.getByLabel("Name buyers see")).toHaveValue("my blue one");
  await seller.getByRole("button", { name: "Write it for me" }).click();
  await expect(seller.getByLabel("Name buyers see")).toHaveValue("The cornflower blue sapphire");
  expect((await row(shop.id)).helpExtra).toBe(99);
  expect(await db.listingHelp.findMany({ where: { businessId: shop.id, source: "EXTRA" } })).toMatchObject([{ source: "EXTRA", tries: 2, itemId: null, tokensIn: 1800, tokensOut: 600 }]);
});

test("saved, the posts are ready with today's price and the link", async () => {
  await seller.getByLabel("Treatment").fill("Heated");
  await seller.locator("#piece-price ~ div input").first().fill("1200");
  await seller.getByRole("button", { name: "Put it in my shop" }).click();
  await seller.waitForURL(/\/listing-help\/.+done=added/);
  await expect(seller.getByText("Added to your shop.")).toBeVisible();
  const item = await db.inventoryItem.findFirstOrThrow({ where: { businessId: shop.id } });
  expect(item.images).toHaveLength(2);
  expect((await db.listingHelp.findFirstOrThrow({ where: { businessId: shop.id, source: "EXTRA" } })).itemId).toBe(item.id);
  const share = seller.locator('[aria-labelledby="share"]');
  await expect(share).toContainText("Look at this sapphire.");
  await expect(share).toContainText("#Gemstone #Jewellery");
  await expect(share).toContainText("Price: ");
  await expect(share).not.toContainText(/investment|Kashmir/i);
  await picture(seller, "helper-posts");

  // The form's mark is used up: it can't be the key to a second stone, and no other shop can use this piece.
  const tries = () => db.listingHelp.aggregate({ _sum: { tries: true }, _count: true, where: { businessId: { in: [shop.id, other.id] } } });
  const before = await tries();
  await callAction(seller, words, words.body);
  await callAction(seller, count, count.body);
  expect(await tries()).toEqual(before);
});

test("other people and other shops get nothing", async ({ browser }) => {
  const item = await db.inventoryItem.findFirstOrThrow({ where: { businessId: shop.id } });
  const them = await t.signIn(browser, "other", "OWNER");
  expect((await them.goto(`/listing-help/${item.id}`))!.status()).toBe(404);
  await db.business.update({ where: { id: other.id }, data: { helpExtra: 5 } });
  await callAction(them, count, count.body.replace(/\{"key":"new:[^"]+"\}/, JSON.stringify({ itemId: item.id })));
  expect(await db.listingHelp.count({ where: { businessId: other.id } })).toBe(0);
  const sales = await t.signIn(browser, "shop", "SALES");
  await sales.goto(`/listing-help/${item.id}`);
  await expect(sales.getByText("You don't have access to this page.")).toBeVisible();
  const extra = (await row(shop.id)).helpExtra;
  await callAction(sales, count, count.body.replace(/new:[0-9a-f-]{36}/, "new:00000000-0000-4000-8000-000000000001"));
  expect((await row(shop.id)).helpExtra).toBe(extra);
});

test("the last stone can't be taken twice", async ({ browser }) => {
  await db.business.update({ where: { id: other.id }, data: { helpExtra: 0 } });
  const them = await t.signIn(browser, "other", "OWNER");
  await them.goto("/my-shop");
  const press = (keys: number[]) => Promise.all(keys.map((n) => callAction(them, count, count.body.replace(/new:[0-9a-f-]{36}/, `new:00000000-0000-4000-8000-00000000000${n}`))));
  const used = (source: "GIFT" | "EXTRA") => db.listingHelp.count({ where: { businessId: other.id, source } });
  await press([1, 2, 3, 4, 5]); // three are free, and not one more
  expect([await used("GIFT"), await used("EXTRA")]).toEqual([3, 0]);
  await db.business.update({ where: { id: other.id }, data: { helpExtra: 1 } });
  await press([6, 7, 8, 9]);
  expect((await row(other.id)).helpExtra).toBe(0);
  expect([await used("GIFT"), await used("EXTRA")]).toEqual([3, 1]);
});

test("the whole system: a piece in stock gets words and photos, and a plan's stones run out", async ({ browser }) => {
  const item = await makeItem(whole, "stock");
  const page = await t.signIn(browser, "whole", "OWNER", scale);
  await page.goto(`/inventory/${item.id}`);
  await page.getByRole("link", { name: "Photos and words" }).click();
  await page.waitForURL(`**/listing-help/${item.id}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("100 of 100 stones left this month.").first()).toBeVisible();
  await page.getByRole("button", { name: "Write it for me" }).click();
  await expect(page.getByLabel("Name buyers see")).toHaveValue("The blue sapphire");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL(/done=saved/);
  expect(await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ name: "The blue sapphire", images: ["/market/share.jpg"], color: "Blue" });
  await expect(page.locator('[aria-labelledby="share"]')).toContainText("Look at this sapphire.");
  await page.setViewportSize({ width: 1280, height: 900 });
  await picture(page, "helper-stock");

  await db.listingHelp.createMany({ data: Array.from({ length: 99 }, (_, i) => ({ businessId: whole.id, key: `used-${i}`, month: new Date().toISOString().slice(0, 7), source: "PLAN" as const })) });
  const next = await makeItem(whole, "next");
  await page.goto(`/listing-help/${next.id}`);
  await expect(page.getByRole("button", { name: "Order 100 stones for $9" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Write it for me" })).toHaveCount(0);
  const { helpExtra } = await row(whole.id);
  expect(helpExtra).toBe(0);
  // The one that is counted already goes on working.
  await page.goto(`/listing-help/${item.id}`);
  await expect(page.getByRole("button", { name: "Write it for me" })).toBeVisible();

  for (const role of BLOCKED) {
    const them = await t.signIn(browser, "whole", role);
    await them.goto(`/listing-help/${item.id}`);
    await expect(them.getByText("You don't have access to this page."), role).toBeVisible();
    await them.context().close();
  }
  const admin = await t.signIn(browser, "whole", "ADMIN");
  await admin.goto(`/listing-help/${item.id}`);
  await expect(admin.getByRole("button", { name: "Save", exact: true })).toBeVisible();
});

test("when the AI doesn't answer nothing is counted, and what was typed is still there", async () => {
  await seller.goto("/my-shop/new", { waitUntil: "networkidle" });
  const { helpExtra } = await row(shop.id);
  await seller.getByLabel("Which stone").fill("Ruby [broken]");
  await seller.getByLabel("Name buyers see").fill("My ruby");
  await seller.getByRole("button", { name: "Write it for me" }).click();
  await expect(seller.getByText("Nothing was counted.")).toBeVisible();
  await expect(seller.getByLabel("Name buyers see")).toHaveValue("My ruby");
  expect((await row(shop.id)).helpExtra).toBe(helpExtra);
});
