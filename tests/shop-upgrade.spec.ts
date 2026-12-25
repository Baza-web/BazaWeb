import { test, expect, type Browser, type Page } from "@playwright/test";
import type { Prisma } from "@prisma/client";
import { DENIED_TEXT, loginAs } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * From the free shop to the whole system: free days that end by themselves, an
 * order that charges nobody, and the platform owner who switches it on. And
 * who must not be able to give themselves any of it.
 *
 * Needs PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>, TENANT_SUBDOMAIN_SUFFIX=.localhost
 * and GEMFLOW_HOME_HOST=gemlog.localhost.
 */
const db = testDb();
const t = throwaway("upgr", db);
const NAME = `Upgrade Shop ${t.run}`;
let shop: Awaited<ReturnType<typeof t.makeBusiness>>;
let other: Awaited<ReturnType<typeof t.makeBusiness>>;
let owner: Page;
let platform: Page;
let start: RecordedAction;
let order: RecordedAction;
let switchOn: RecordedAction;
let show: RecordedAction;

test.describe.configure({ mode: "serial" });

const row = (id = shop.id) => db.business.findUniqueOrThrow({ where: { id } });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const scale = process.env.SHOTS_DIR ? 2 : 1;
const picture = async (page: Page, name: string, width = 390) => {
  if (width === 390) {
    await page.setViewportSize({ width, height: 844 });
    expect(await fits(page), name).toBe(true);
  }
  await t.shot(page, name, width);
};
const pieces = (b: typeof shop, key: string, n: number, more: Partial<Prisma.InventoryItemCreateManyInput> = {}) =>
  db.inventoryItem.createMany({ data: Array.from({ length: n }, (_, i) => ({ businessId: b.id, branchId: b.branchId, sku: `UP-${t.run}-${key}-${i}`, name: `${key} ${i} ${t.run}`, category: "LOOSE_STONE" as const, costPrice: 10, sellingPrice: 100, visibility: "PUBLIC" as const, images: ["/market/share.jpg"], createdAt: new Date(Date.UTC(2026, 0, 1, 0, i + (key === "late" ? 500 : 0))), ...more })) });
const plan = (page: Page, label: string) => page.locator("li.card", { has: page.getByRole("heading", { name: label, exact: true }) });

test.beforeAll(async ({ browser }) => {
  await t.removeAll();
  shop = await t.makeBusiness("shop", ["OWNER", "ADMIN", "SALES"], { name: NAME, currency: "USD" });
  other = await t.makeBusiness("other", ["OWNER"], { name: `Waiting Shop ${t.run}`, currency: "USD" });
  await db.business.updateMany({ where: { id: { in: [shop.id, other.id] } }, data: { tools: ["shop"], plan: "FREE", grantedFree: false, marketStatus: "WAITING" } });
  await pieces(shop, "early", 3);
  owner = await t.signIn(browser, "shop", "OWNER", scale);
  platform = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
});

test.afterAll(async () => {
  await t.removeAll();
  await db.$disconnect();
});

test("a shop nobody has looked at yet can read about it and start nothing", async () => {
  await owner.goto("/settings/plan");
  await expect(owner.getByText("When yours is approved, you can start here.")).toBeVisible();
  await expect(owner.getByRole("button", { name: /^(Try|Order)/ })).toHaveCount(0);
  await db.business.update({ where: { id: shop.id }, data: { marketStatus: "APPROVED" } });
});

test("one press opens the whole system, with the shop's pieces in it", async ({ baseURL }) => {
  await owner.goto("/accounting");
  await expect(owner.getByRole("heading", { name: "That page is part of the full system" })).toBeVisible();
  await owner.getByRole("link", { name: "See the full system" }).click();
  await owner.waitForURL("**/settings/plan");
  await owner.waitForLoadState("networkidle");
  await expect(plan(owner, "Pro").getByRole("button", { name: "Order Pro" })).toBeVisible();
  await expect(owner.getByRole("button", { name: "Try Pro free" })).toHaveCount(0);
  await picture(owner, "upgrade-choose-phone");
  await picture(owner, "upgrade-choose", 1280);
  const calls = recordServerActions(owner);
  await plan(owner, "Starter").getByRole("button", { name: "Try Starter free" }).click();
  await owner.waitForURL("**/settings/plan?started=1");
  start = calls.at(-1)!;
  const b = await row();
  expect([b.tools, b.trialPlan, b.plan]).toEqual([["shop"], "STARTER", "FREE"]);
  const days = (b.trialEndsAt!.getTime() - Date.now()) / 86400000;
  expect(days).toBeGreaterThan(6.9);
  expect(days).toBeLessThan(7.1);
  await expect(owner.getByRole("heading", { name: "It is on. Start here" })).toBeVisible();
  await expect(owner.getByText("Your free days of the full system last until")).toBeVisible();
  await picture(owner, "upgrade-started-phone");

  for (const [path, text] of [["/inventory", `early 0 ${t.run}`], ["/sales/new", `early 1`], ["/accounting", "Accounting"], ["/inventory/labels", "sticker"]]) {
    expect((await owner.goto(path))!.status(), path).toBeLessThan(400);
    expect(new URL(owner.url()).pathname, path).toBe(path);
    expect((await owner.content()).toLowerCase(), path).toContain(text.toLowerCase());
  }
  // Starter, not more: reports belong to the next plan.
  await owner.goto("/reports");
  await expect(owner.getByText(/Growth/).first()).toBeVisible();
  // Buyers notice nothing.
  const page = await owner.context().browser()!.newPage();
  expect((await page.goto(`http://gemlog.localhost:${new URL(baseURL!).port}/shops/${shop.slug}`))!.status()).toBe(200);
  await page.close();
  // Not a second time, and not for longer.
  await callAction(owner, start, start.body);
  expect((await row()).trialEndsAt).toEqual(b.trialEndsAt);
});

test("only the owner of the shop decides, and never before the shop is approved", async ({ browser }) => {
  for (const role of ["ADMIN", "SALES"]) {
    const page = await t.signIn(browser, "shop", role);
    await page.goto("/settings/plan");
    await expect(page.getByText(DENIED_TEXT), role).toBeVisible();
    await expect(page.getByText("Your free days of the full system"), role).toHaveCount(0);
  }
  const them = await t.signIn(browser, "other");
  await them.goto("/settings/plan");
  await callAction(them, start, start.body);
  expect((await row(other.id)).trialEndsAt, "a waiting shop").toBeNull();
  const admin = await t.signIn(browser, "shop", "ADMIN");
  await db.business.update({ where: { id: shop.id }, data: { trialEndsAt: null, trialPlan: null } });
  await admin.goto("/settings");
  await callAction(admin, start, start.body);
  expect((await row()).trialEndsAt, "an admin").toBeNull();
  await db.business.update({ where: { id: shop.id }, data: { trialEndsAt: new Date(Date.now() + 86400000), trialPlan: "STARTER" } });
});

test("the days end by themselves: the free shop is back, with 20 pieces shown and nothing deleted", async ({ baseURL }) => {
  await pieces(shop, "late", 22);
  await db.business.update({ where: { id: shop.id }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
  await owner.goto("/accounting");
  await expect(owner.getByRole("heading", { name: "That page is part of the full system" })).toBeVisible();
  await expect(owner.getByText("Your free days of the full system last until")).toHaveCount(0);
  await expect.poll(async () => (await row()).trialClosedAt).not.toBeNull();
  const shown = await db.inventoryItem.findMany({ where: { businessId: shop.id, visibility: "PUBLIC" }, select: { name: true } });
  expect(shown).toHaveLength(20);
  expect(shown.filter((i) => i.name.startsWith("early")), "the ones from before stay").toHaveLength(3);
  expect(await db.inventoryItem.count({ where: { businessId: shop.id } })).toBe(25);
  await expect.poll(() => db.notification.findMany({ where: { staffId: shop.staff.OWNER, title: "Your free days are over" }, select: { body: true } })).toEqual([{ body: "Everything you wrote is kept, and your shop stays open. A free shop shows 20 pieces, so 5 are hidden now." }]);

  // Showing a hidden one again is a swap, not one more.
  await owner.goto("/my-shop", { waitUntil: "networkidle" });
  const calls = recordServerActions(owner);
  const hidden = await db.inventoryItem.findFirstOrThrow({ where: { businessId: shop.id, visibility: "SHOP" } });
  await owner.locator("li", { hasText: hidden.name }).getByRole("button", { name: /^Show/ }).click();
  await expect(owner.getByText("A free shop shows 20 pieces at a time. Hide another one first.")).toBeVisible();
  show = calls.at(-1)!;
  expect(show.body).toContain(hidden.id);
  await db.inventoryItem.updateMany({ where: { businessId: shop.id, name: `early 0 ${t.run}` }, data: { visibility: "SHOP" } });
  await callAction(owner, show, show.body);
  expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: hidden.id } })).visibility).toBe("PUBLIC");
  const page = await owner.context().browser()!.newPage();
  expect((await page.goto(`http://gemlog.localhost:${new URL(baseURL!).port}/shops/${shop.slug}`))!.status()).toBe(200);
  await page.close();
});

test("an order charges nobody and opens nothing; it can be changed and taken back", async () => {
  await owner.goto("/settings/plan", { waitUntil: "networkidle" });
  await expect(owner.getByText("Your free days are over. Everything you wrote is kept, and opens again with a plan.")).toBeVisible();
  await expect(owner.getByRole("button", { name: /^Try/ })).toHaveCount(0);
  const calls = recordServerActions(owner);
  await plan(owner, "Starter").getByRole("button", { name: "Order Starter" }).click();
  await expect(owner.getByRole("heading", { name: "You ordered Starter" })).toBeVisible();
  order = calls.at(-1)!;
  await owner.getByRole("button", { name: "Take the order back" }).click();
  await expect(owner.getByRole("heading", { name: "You ordered Starter" })).toHaveCount(0);
  expect((await row()).askedPlan).toBeNull();
  await plan(owner, "Growth").getByRole("button", { name: "Order Growth" }).click();
  await expect(owner.getByRole("heading", { name: "You ordered Growth" })).toBeVisible();
  await picture(owner, "upgrade-ordered-phone");
  expect([(await row()).tools, (await row()).plan]).toEqual([["shop"], "FREE"]);
  await owner.goto("/accounting");
  await expect(owner.getByRole("heading", { name: "That page is part of the full system" })).toBeVisible();
  // Nonsense in place of a plan orders nothing.
  await callAction(owner, order, order.body.replaceAll("STARTER", "FREE"));
  expect((await row()).askedPlan).toBe("BASIC");
  await expect.poll(() => db.notification.count({ where: { title: "A shop wants the full system", body: `${NAME} ordered Growth, $49/mo.` } })).toBeGreaterThan(0);
});

test("the platform owner switches it on; nobody else can", async ({ browser }) => {
  await loginAs(platform, "OWNER");
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("article", { hasText: NAME });
  await expect(card.getByText("Growth, $49/mo")).toBeVisible();
  await expect(card.getByText("The free days are over.")).toBeVisible();
  await picture(platform, "upgrade-order-platform", 1280);
  // The order was changed after this page was opened: what is on the page is not switched on.
  const calls = recordServerActions(platform);
  await db.business.update({ where: { id: shop.id }, data: { askedPlan: "PRO" } });
  await card.getByRole("button", { name: "Paid, switch Growth on" }).click();
  await expect(card.getByText("The shop changed its order, or has a plan already.")).toBeVisible();
  switchOn = calls.at(-1)!;
  expect((await row()).tools).toEqual(["shop"]);
  await db.business.update({ where: { id: shop.id }, data: { askedPlan: "BASIC" } });

  for (const [key, role] of [["shop", "OWNER"], ["other", "OWNER"]]) {
    const page = await t.signIn(browser, key, role);
    await page.goto("/platform-admin/shops");
    await expect(page.getByText(DENIED_TEXT)).toBeVisible();
    await callAction(page, switchOn, switchOn.body);
    expect((await row()).tools, `${key} ${role}`).toEqual(["shop"]);
  }

  await card.getByRole("button", { name: "Paid, switch Growth on" }).click();
  await expect(card).toHaveCount(0);
  const b = await row();
  expect([b.tools, b.plan, b.askedPlan]).toEqual([[], "BASIC", null]);
  expect(await db.platformClient.count({ where: { businessId: shop.id } })).toBe(1);
  await expect.poll(() => db.notification.count({ where: { staffId: shop.staff.OWNER, title: "Growth is on" } })).toBe(1);
  await owner.goto("/reports");
  expect(new URL(owner.url()).pathname).toBe("/reports");
  await expect(owner.getByRole("heading", { level: 1, name: /Reports/ })).toBeVisible();
  await owner.goto("/settings/plan");
  await owner.waitForURL("**/settings");
  await expect(owner.getByText("You're on the Growth plan ($49/mo).")).toBeVisible();
  expect(await db.inventoryItem.count({ where: { businessId: shop.id } }), "every piece is still there").toBe(25);
  // The old free-days button does nothing to a paying business.
  await callAction(owner, start, start.body);
  await callAction(owner, order, order.body);
  const after = await row();
  expect([after.plan, after.askedPlan, after.tools]).toEqual(["BASIC", null, []]);
});
