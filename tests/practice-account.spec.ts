import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./support/accounts";
import { callAction, recordServerActions, testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Practice accounts (src/lib/practice.ts): made in Platform Admin, full of
 * made-up records that add up, never shown to the public, and the only
 * businesses that can be emptied. Needs the app started with
 * PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>.
 */
const db = testDb();
const tw = throwaway("practice-test", db);
const NAME = `Practice test ${tw.run}`;
const SLUG = `practice-test-${tw.run}`;
const EMAIL = `owner.practice.${tw.run}@example.com`;
const PASSWORD = `Tw!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const scale = process.env.SHOTS_DIR ? 2 : 1;

test.describe.configure({ mode: "serial" });
let platform: Page;
let shop: Page;
let real: Awaited<ReturnType<typeof tw.makeBusiness>>;

test.beforeAll(async ({ browser }) => {
  await tw.removeAll();
  real = await tw.makeBusiness("real", ["OWNER"], { name: `Practice test real ${tw.run}` });
  await db.customer.create({ data: { name: "A real customer", businessId: real.id, branchId: real.branchId } });
  platform = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
  await loginAs(platform, "OWNER");
  await platform.goto("/platform-admin");
  test.skip(await platform.getByText("You don't have access to this page.").isVisible(), "the demo Owner isn't a platform admin here (PLATFORM_SUPERADMIN_EMAILS)");
});
test.afterAll(() => tw.removeAll());

const practice = () => db.business.findUniqueOrThrow({ where: { slug: SLUG } });
const cardOf = (slug: string) => platform.locator(".card").filter({ hasText: `subdomain links): ${slug}` });
async function counts(businessId: string) {
  const where = { businessId };
  const [sales, items, staff, customers, entries] = await Promise.all([db.sale.count({ where }), db.inventoryItem.count({ where }), db.staff.count({ where }), db.customer.count({ where }), db.journalEntry.count({ where })]);
  return { sales, items, staff, customers, entries };
}

test("one tick makes a shop full of made-up records, on nobody's client list", async () => {
  await platform.goto("/platform-admin", { waitUntil: "networkidle" });
  await platform.fill('input[name="businessName"]', NAME);
  await platform.fill('input[name="ownerEmail"]', EMAIL);
  await platform.fill('input[name="ownerPassword"]', PASSWORD);
  await platform.locator("#new-business-currency").selectOption("LKR");
  await platform.getByRole("checkbox", { name: "Practice account, to show to customers" }).check();
  await tw.shot(platform, "practice-create", 390, 844);
  await platform.getByRole("button", { name: "Create business" }).click();
  await expect(platform.getByText(`Practice account "${NAME}" is ready. Sign in as ${EMAIL}`)).toBeVisible();

  const b = await practice();
  expect(b.practiceFilledAt).not.toBeNull();
  expect(await db.platformClient.count({ where: { businessId: b.id } })).toBe(0);
  const c = await counts(b.id);
  expect(c.sales).toBeGreaterThan(200);
  expect(c.items).toBe(32);
  expect(c.staff).toBe(6);
  await expect(cardOf(SLUG)).toContainText("Practice account. Made-up records up to");
  await expect(cardOf(SLUG).getByText("Approved gem dealer")).toHaveCount(0);
  await tw.shot(platform, "practice-admin", 1280, 900);
});

test("its pages open, say it is practice, and the books are in order", async ({ browser }) => {
  test.setTimeout(150_000);
  shop = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
  await shop.goto("/login", { waitUntil: "networkidle" });
  await shop.fill('input[name="email"]', EMAIL);
  await shop.fill('input[name="password"]', PASSWORD);
  await shop.click('button[type="submit"]');
  await shop.waitForURL((u) => !u.pathname.includes("/login"));

  const pages: [path: string, shows: string | RegExp][] = [
    ["/dashboard", /.+/], ["/inventory", "Silver Stud Earrings"], ["/customers", "Amaya Wickramasinghe"], ["/sales", /INV-0\d\d\d/], ["/accounting", "Rent"],
    ["/accounting/payroll", "Nadeesha Perera"], ["/accounting/ar-aging", /INV-\d+|Tharindu|Amaya/], ["/accounting/cash-drawer", /.+/], ["/accounting/balance-sheet", /.+/],
    ["/purchasing", "PO-0004"], ["/orders", /.+/], ["/orders/all", "ORD-0003"], ["/repairs", "Two claws worn"], ["/brokers", "Imran Saleem"], ["/brokers/buyers", "Alexandrite Pendant"], ["/inventory/booths", "City Gem Fair"], ["/inventory/where", /.+/], ["/name-necklaces/list", "Priya"], ["/roster", "Kasun Fernando"], ["/attendance", /.+/], ["/leave", "Ishara Silva"],
    ["/staff", "Chamara Bandara"], ["/tasks", "Count the silver display"], ["/targets", "Kasun Fernando"], ["/reports", /.+/], ["/reports/insights", /.+/], ["/whatsapp-orders", "Pearl Drop Earrings"], ["/settings", "This is a practice account."],
  ];
  for (const [path, shows] of pages) {
    const response = await shop.goto(path);
    expect(response!.status(), path).toBe(200);
    await expect(shop.locator("main"), path).toContainText(shows);
    await expect(shop.getByText("The people, sales and amounts here are made up."), path).toBeVisible();
    await expect(shop.getByText(/Something went wrong|don't have access|isn't part of|upgrade/i), path).toHaveCount(0);
  }
  await shop.goto("/accounting/health-check");
  await expect(shop.locator("main")).toContainText("Everything checks out");
  // Two pages that work out the same thing agree.
  const amount = async (label: string) => (await shop.locator("main div, main a").filter({ hasText: label }).filter({ hasText: /[\d,]+\.\d\d/ }).last().innerText()).match(/[\d,]+\.\d\d/)![0];
  await shop.goto("/dashboard");
  const dashboard = [await amount("Total sales"), await amount("Owed to suppliers")];
  await shop.goto("/reports");
  expect([await amount("Revenue (range)"), await amount("Owed to suppliers")]).toEqual(dashboard);
  // Last month's pay is on the page as paid, under its own dates.
  const first = new Date();
  first.setUTCDate(1);
  const [from, to] = [new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - 1, 1)), new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 0))].map((d) => d.toISOString().slice(0, 10));
  await shop.goto(`/accounting/payroll?periodStart=${from}&periodEnd=${to}`);
  await expect(shop.locator("main")).toContainText(new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(to)));
  await expect(shop.locator("tbody tr").filter({ hasText: "Kasun Fernando" })).toContainText("PAID");
  await tw.shot(shop, "practice-payroll-paid", 1280, 900);
  for (const [path, name] of [["/dashboard", "dashboard"], ["/accounting", "accounting"], ["/customers", "customers"], ["/orders", "orders"], ["/reports", "reports"], ["/whatsapp-orders", "messages"], ["/accounting/payroll", "payroll"], ["/brokers", "goods"], ["/inventory/booths", "fair"]]) {
    if (!process.env.SHOTS_DIR) break;
    await shop.goto(path, { waitUntil: "networkidle" });
    await tw.shot(shop, `practice-${name}`, 1280, 900);
    await tw.shot(shop, `practice-${name}-phone`, 390, 844);
  }
});

test("shown with only the jewellers' three tools, each has something in it", async () => {
  const b = await practice();
  await db.business.update({ where: { id: b.id }, data: { tools: ["goods", "fair", "necklaces"] } });
  await shop.goto("/dashboard", { waitUntil: "networkidle" });
  const figure = (label: string) => shop.locator("dl > div").filter({ hasText: label }).locator("dd");
  for (const [label, value] of [["Pieces out", "9"], ["Late to come back", "1"], ["Stands open now", "1"], ["Items there", "3"], ["Names on the list", "4"], ["Design not chosen yet", "2"]]) await expect(figure(label), label).toHaveText(value);
  await expect(figure("Sold there")).toContainText("163,000");
  await tw.shot(shop, "three-tools", 1280, 800);
  await tw.shot(shop, "three-tools-phone", 390, 844);
  await shop.getByRole("link", { name: "Sell at City Gem Fair" }).click();
  await expect(shop.locator("main")).toContainText("3 stones at this booth.");
  await shop.getByLabel(/type a stock number/).fill("cornflower");
  await expect(shop.locator("main")).toContainText("Cornflower Sapphire Ring");
  await db.business.update({ where: { id: b.id }, data: { tools: [] } });
});

test("an expense typed by hand goes on top of the made-up books", async () => {
  const b = await practice();
  const last = await db.journalEntry.findFirstOrThrow({ where: { businessId: b.id }, orderBy: { entryNumber: "desc" } });
  await shop.goto("/accounting", { waitUntil: "networkidle" });
  const form = shop.locator("form").filter({ has: shop.locator('input[name="receiptImage"]') });
  await form.locator('input[name="category"]').fill("Marketing");
  await form.locator('input[name="description"]').fill("Typed by hand");
  await form.locator('input[name="amount"]').fill("1500");
  await form.locator('button[type="submit"]').click();
  await expect.poll(() => db.expense.count({ where: { businessId: b.id, description: "Typed by hand" } })).toBe(1);
  const next = await db.journalEntry.findFirstOrThrow({ where: { businessId: b.id }, orderBy: { entryNumber: "desc" } });
  expect(Number(next.entryNumber.slice(3))).toBe(Number(last.entryNumber.slice(3)) + 1);
});

test("made-up pieces never reach the public or the dealers, whatever is switched on", async ({ browser, baseURL }) => {
  const b = await practice();
  await db.business.update({ where: { id: b.id }, data: { storefrontEnabled: true, subdomainEnabled: true, whatsappContactNumber: "12025550100", tradeApprovedAt: new Date() } });
  await db.inventoryItem.updateMany({ where: { businessId: b.id }, data: { visibility: "PUBLIC" } });
  const item = await db.inventoryItem.findFirstOrThrow({ where: { businessId: b.id, quantity: { gt: 0 } } });
  const visitor = await (await browser.newContext()).newPage();
  const at = (path: string, host = "gemlog") => `http://${host}.localhost:${new URL(baseURL!).port}${path}`;
  for (const path of ["/", "/?q=Sapphire"]) {
    expect((await visitor.goto(at(path)))!.status()).toBe(200);
    await expect(visitor.getByText(NAME)).toHaveCount(0);
    await expect(visitor.getByText("Blue Sapphire 2.12 ct")).toHaveCount(0);
  }
  for (const url of [at(`/listing/${item.id}`), at(`/shops/${SLUG}`), at(`/shop/${item.sku}`, SLUG)]) expect((await visitor.goto(url))!.status(), url).toBe(404);
  await visitor.goto(at("/shop", SLUG));
  await expect(visitor.locator("main")).toContainText("This storefront isn't available");
  await visitor.context().close();
  await shop.goto("/trade");
  await expect(shop.locator("main")).not.toContainText("Blue Sapphire 2.12 ct");
  await shop.goto("/inventory/marketplace");
  await expect(shop.locator("main")).toContainText("never shown to the public or to dealers");
  await db.business.update({ where: { id: b.id }, data: { tradeApprovedAt: null } });
});

test("fill it again: a fresh shop, the same sign-in, and what was typed is gone", async () => {
  const before = await practice();
  await platform.goto("/platform-admin", { waitUntil: "networkidle" });
  const card = cardOf(SLUG);
  await card.getByRole("checkbox", { name: "Yes, delete what is in it now" }).check();
  await card.getByRole("button", { name: "Fill it again" }).click();
  await expect(platform.getByText(`"${NAME}" is filled again with records up to today.`)).toBeVisible();
  const after = await practice();
  expect(after.practiceFilledAt!.getTime()).toBeGreaterThan(before.practiceFilledAt!.getTime());
  expect(await db.expense.count({ where: { businessId: after.id, description: "Typed by hand" } })).toBe(0);
  expect((await counts(after.id)).staff).toBe(6);
  await shop.goto("/dashboard");
  await expect(shop).toHaveURL(/dashboard/); // still signed in
});

test("only the platform owner may do it, and never to a real business", async () => {
  const b = await practice();
  const wanted = async (businessId: string) => ({ filled: (await db.business.findUniqueOrThrow({ where: { id: businessId } })).practiceFilledAt?.getTime(), ...(await counts(businessId)) });
  await platform.goto("/platform-admin", { waitUntil: "networkidle" });
  const card = cardOf(SLUG);
  await card.getByRole("checkbox", { name: "Yes, delete what is in it now" }).check();
  const calls = recordServerActions(platform);
  await card.getByRole("button", { name: "Fill it again" }).click();
  await expect(platform.getByText(`"${NAME}" is filled again`)).toBeVisible();
  const action = calls[0];
  expect(action.body, "the request names the practice account").toContain(b.id);

  // The practice account's own owner, sending the very same request.
  const before = await wanted(b.id);
  await callAction(shop, action, action.body);
  expect(await wanted(b.id)).toEqual(before);

  // The platform owner, sending it for a real business: refused, nothing in it changed.
  const untouched = await wanted(real.id);
  await callAction(platform, action, action.body.replaceAll(b.id, real.id));
  expect(await wanted(real.id)).toEqual(untouched);
  expect(untouched.customers).toBe(1);
  await expect(cardOf(real.slug).getByRole("button", { name: "Fill it again" })).toHaveCount(0);
});

test("deleting: a real business with records is still refused, a practice account goes with everything in it", async () => {
  const remove = async (slug: string) => {
    await platform.goto("/platform-admin", { waitUntil: "networkidle" });
    await cardOf(slug).locator('input[name="confirmSlug"]').fill(slug);
    await cardOf(slug).getByRole("button", { name: "Delete business" }).click();
  };
  await remove(real.slug);
  await expect(platform.getByText("still has real data")).toBeVisible();
  expect((await counts(real.id)).customers).toBe(1);

  const b = await practice();
  await remove(SLUG);
  await expect(platform.getByText(`"${NAME}" was permanently deleted.`)).toBeVisible();
  expect(await counts(b.id)).toEqual({ sales: 0, items: 0, staff: 0, customers: 0, entries: 0 });
  expect(await db.business.count({ where: { id: b.id } })).toBe(0);
  await shop.goto("/dashboard");
  await expect(shop).toHaveURL(/login/);
});
