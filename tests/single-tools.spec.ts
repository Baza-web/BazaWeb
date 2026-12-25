import crypto from "node:crypto";
import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/** Businesses with only some tools (src/lib/tools.ts): what they can and cannot open, whatever way they try. */
const db = testDb();
const t = throwaway("tools", db);
type Made = Awaited<ReturnType<typeof t.makeBusiness>>;
let people: Made, shop: Made, whole: Made;
let itemId: string, customerId: string, orderId: string, brokerId: string, boothId: string;

const with_ = (id: string, tools: string[]) => db.business.update({ where: { id }, data: { tools, plan: "FREE", grantedFree: true } });
const menu = (page: Page) => page.locator("aside nav a").evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href")!))]);

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await t.removeAll();
  people = await t.makeBusiness("people", ["OWNER", "SALES"], { name: "Harbour Cafe" });
  shop = await t.makeBusiness("shop", ["OWNER", "SALES"], { name: "Corner Shop" });
  whole = await t.makeBusiness("whole", ["OWNER"], { name: "Whole House" });
  await with_(people.id, ["people"]);
  const at = { branchId: shop.branchId, businessId: shop.id };
  itemId = (await db.inventoryItem.create({ data: { name: "Blue mug", sku: `MUG-${t.run}`, category: "OTHER", quantity: 5, sellingPrice: 1500, costPrice: 700, ...at } })).id;
  customerId = (await db.customer.create({ data: { name: "Test Customer", email: "test.customer@example.com", ...at } })).id;
  const sale = await db.sale.create({ data: { invoiceNumber: `T-${t.run}`, subtotal: 1500, total: 1500, customerId, staffId: shop.staff.OWNER, ...at } });
  // Two mugs with an agent, one ring at a fair.
  const by = { createdById: shop.staff.OWNER };
  brokerId = (await db.broker.create({ data: { name: "Test Agent", ...by, ...at } })).id;
  await db.brokerMemo.create({ data: { memoNumber: `M-${t.run}`, brokerId, expectedReturnAt: new Date(Date.now() - 3 * 86400000), ...by, ...at, items: { create: { inventoryItemId: itemId, quantity: 2, valueEach: 1500, businessId: shop.id } } } });
  const ring = await db.inventoryItem.create({ data: { name: "Silver ring", sku: `RING-${t.run}`, category: "RING", quantity: 1, sellingPrice: 9000, costPrice: 4000, status: "AT_BOOTH", ...at } });
  boothId = (await db.booth.create({ data: { name: "Winter Fair", currency: "LKR", ...by, ...at, stones: { create: { inventoryItemId: ring.id, quantity: 1, businessId: shop.id } } } })).id;
  const due = new Date(Date.now() + 86400000);
  orderId = (await db.order.create({ data: { orderNumber: `O-${t.run}`, orderType: "Custom", productOrService: "Mug with a name", customerId, primaryStaffId: shop.staff.OWNER, createdById: shop.staff.OWNER, originalDeadline: due, currentDeadline: due, relatedSaleId: sale.id, ...at } })).id;
});
test.afterAll(async () => {
  await t.removeAll();
  await db.$disconnect();
});

test("People Desk: its pages open, everything else is closed by address", async ({ browser }) => {
  const page = await t.signIn(browser, "people");
  await expect(page.getByRole("heading", { name: "People Desk" })).toBeVisible();
  for (const path of ["/roster", "/attendance", "/leave", "/groups", "/accounting/payroll", "/staff", "/settings", "/branches", "/account"]) {
    const res = await page.goto(path);
    expect(new URL(page.url()).pathname, path).toBe(path);
    expect(res!.status(), path).toBe(200);
  }
  for (const path of ["/sales", "/sales/new", "/accounting", "/accounting/cash-drawer", "/inventory", "/inventory/booths", "/inventory/%62ooths", "/customers", "/orders", "/reports", "/repairs", "/qr", "/travel", "/purchasing", "/whatsapp-orders", "/certification", "/brokers", "/import", "/email"]) {
    await page.goto(path);
    expect(new URL(page.url()).pathname, path).toBe("/not-included");
  }
  await expect(page.getByRole("link", { name: "Ask about it" })).toBeVisible();
});

test("saying another address in a header doesn't open anything", async ({ browser }) => {
  const page = await t.signIn(browser, "people");
  for (const headers of [{ "x-app-path": "/roster" }, { "x-middleware-request-x-app-path": "/roster" }, { "x-middleware-subrequest": "src/middleware:src/middleware:src/middleware:src/middleware:src/middleware" }] as Record<string, string>[]) {
    const sales = await page.request.get("/sales", { headers, maxRedirects: 0 });
    expect(await sales.text(), JSON.stringify(headers)).not.toContain("New sale");
    expect((await page.request.get("/api/export/sales", { headers })).status(), JSON.stringify(headers)).not.toBe(200);
  }
});

test("moving inside the app is checked as well, and downloads follow the tool", async ({ browser }) => {
  const page = await t.signIn(browser, "people");
  const rsc = await page.request.get("/sales?_rsc=1", { headers: { RSC: "1" }, maxRedirects: 0 });
  expect(await rsc.text()).not.toContain("New sale");
  expect((await page.request.get("/api/export/staff")).status()).toBe(200);
  for (const name of ["sales", "customers", "inventory", "accounting", "balance-sheet", "orders", "purchasing"]) {
    expect((await page.request.get(`/api/export/${name}`)).status(), name).toBe(401);
  }
});

test("the menu shows only what they have, for the owner and for staff", async ({ browser }) => {
  const owner = await t.signIn(browser, "people");
  await owner.goto("/dashboard");
  const seen = await menu(owner);
  expect(seen).toEqual(expect.arrayContaining(["/dashboard", "/roster", "/attendance", "/leave", "/staff", "/accounting/payroll", "/settings"]));
  for (const href of ["/sales", "/accounting", "/inventory", "/customers", "/travel", "/certification"]) expect(seen).not.toContain(href);

  const staff = await t.signIn(browser, "people", "SALES");
  await staff.goto("/dashboard");
  expect(await menu(staff)).not.toContain("/accounting/payroll");
  await expect(staff.getByRole("link", { name: "My roster" })).toBeVisible();
  await expect(staff.getByText("Clocked in now")).toHaveCount(0);
  await expect(staff.getByRole("button", { name: /clock in/i }).first()).toBeVisible();
  await staff.goto("/accounting/payroll");
  await expect(staff.getByText("Mark paid")).toHaveCount(0); // open to the business, not to this role

  // Every link on the pages they have leads somewhere they may go.
  for (const path of ["/dashboard", "/roster", "/attendance", "/leave", "/groups", "/staff", "/settings", "/branches", "/accounting/payroll"]) {
    await owner.goto(path);
    const links = [...new Set(await owner.locator("a[href^='/']").evaluateAll((all) => all.map((a) => a.getAttribute("href")!)))];
    for (const href of links.filter((h) => !h.startsWith("/api/auth"))) {
      const res = await owner.request.get(href, { maxRedirects: 0 });
      expect(res.headers()["location"] ?? "", `${path} links to ${href}`).not.toContain("not-included");
    }
  }
});

const PAGES: Record<string, string[]> = {
  books: ["/accounting", "/accounting/statements", "/reports", "/purchasing", "/import"],
  messages: ["/whatsapp-orders"],
  stock: ["/inventory/new", "/inventory/bulk-add", "/inventory/transfers", "/inventory/labels", "/qr"],
  counter: ["/sales/new", "/accounting/cash-drawer"],
  customers: ["/email"],
  jobs: ["/orders/new", "/repairs", "/workshop"],
  goods: ["/brokers", "/brokers/buyers", "/inventory/new"],
  fair: ["/inventory/booths", "/inventory/labels", "/sales/new"],
  necklaces: ["/name-necklaces/list"],
};

for (const [tool, extra] of Object.entries(PAGES)) {
  test(`${tool}: every page of it opens, and no link on them is a dead end`, async ({ browser }) => {
    await with_(shop.id, [tool]);
    const page = await t.signIn(browser, "shop");
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: /clock in/i })).toHaveCount(0);
    const inMenu = (await menu(page)).filter((h) => h.startsWith("/"));
    const has = (part: string) => inMenu.includes(part);
    const pages = [...inMenu, ...extra];
    if (has("/inventory")) pages.push(`/inventory/${itemId}`);
    if (has("/customers")) pages.push(`/customers/${customerId}`);
    if (has("/orders")) pages.push(`/orders/${orderId}`);
    if (has("/brokers")) pages.push(`/brokers/${brokerId}`);
    if (has("/inventory/booths")) pages.push(...["", "/take", "/back", "/sell", "/list"].map((p) => `/inventory/booths/${boothId}${p}`));
    const tried = new Set<string>();
    for (const path of [...new Set(pages)]) {
      const res = await page.goto(path);
      expect(res!.status(), path).toBe(200);
      expect(new URL(page.url()).pathname, path).toBe(path);
      const links = await page.locator("a[href^='/']").evaluateAll((all) => all.map((a) => a.getAttribute("href")!));
      const fresh = [...new Set(links)].filter((h) => !h.startsWith("/api/auth") && !tried.has(h));
      fresh.forEach((h) => tried.add(h));
      const answers = await Promise.all(fresh.map((h) => page.request.get(h, { maxRedirects: 0 })));
      answers.forEach((a, i) => expect.soft(`${a.status()} ${a.headers()["location"] ?? ""}`, `${path} links to ${fresh[i]}`).not.toMatch(/not-included|^[45]/));
    }
  });
}

test("goods, fair and necklaces: right numbers, for the right people, and nothing of each other", async ({ browser }) => {
  await with_(shop.id, ["goods"]);
  const owner = await t.signIn(browser, "shop");
  const seller = await t.signIn(browser, "shop", "SALES");
  const figure = (page: Page, label: string) => page.locator("dl > div").filter({ hasText: label }).locator("dd");
  await owner.goto("/dashboard");
  await expect(figure(owner, "Pieces out")).toHaveText("2");
  await expect(figure(owner, "What they are worth")).toContainText("3,000");
  await expect(figure(owner, "Late to come back")).toHaveText("1");
  await seller.goto("/dashboard");
  await expect(seller.getByText("Pieces out")).toHaveCount(0);
  await expect(seller.getByRole("link", { name: "Record a sale" })).toBeVisible();
  for (const path of ["/brokers", "/brokers/buyers", `/brokers/${brokerId}`]) {
    await seller.goto(path);
    await expect(seller.getByText("Test Agent"), path).toHaveCount(0); // open to the business, not to this role
  }
  for (const path of ["/inventory/booths", `/inventory/booths/${boothId}`, "/name-necklaces", "/accounting"]) {
    await owner.goto(path);
    expect(new URL(owner.url()).pathname, path).toBe("/not-included");
  }

  await with_(shop.id, ["fair"]);
  await seller.goto("/dashboard");
  await expect(figure(seller, "Items there")).toHaveText("1");
  await seller.getByRole("link", { name: "Sell at Winter Fair" }).click();
  await expect(seller).toHaveURL(new RegExp(`/inventory/booths/${boothId}/sell`));
  for (const path of ["/brokers", "/inventory/where", "/inventory/lab-trips", "/inventory/marketplace"]) {
    await owner.goto(path);
    expect(new URL(owner.url()).pathname, path).toBe("/not-included");
  }

  await with_(shop.id, ["necklaces"]);
  await db.necklaceName.create({ data: { id: crypto.randomUUID(), businessId: shop.id, name: "Zara" } });
  await seller.goto("/dashboard");
  await expect(figure(seller, "Design not chosen yet")).toHaveText("1");
  await seller.getByRole("link", { name: "Print many names" }).click();
  await expect(seller.locator("main")).toContainText("Zara");
  for (const path of ["/inventory", "/sales", "/customers", "/orders", "/brokers", "/inventory/booths"]) {
    await owner.goto(path);
    expect(new URL(owner.url()).pathname, path).toBe("/not-included");
  }
});

test("a real change still saves, and a big photo arrives whole", async ({ browser }) => {
  const page = await t.signIn(browser, "people");
  await page.goto("/leave");
  await t.shot(page, "leave");
  await page.goto("/settings");
  // A 6 MB picture through the logo form: every byte passes the new middleware.
  const png = Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), Buffer.alloc(6 * 1024 * 1024)]);
  const before = (await db.business.findUniqueOrThrow({ where: { id: people.id } })).logoUrl;
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  const form = page.locator("form", { has: page.locator('input[type="file"]') }).first();
  await form.locator('button[type="submit"]').click();
  await expect.poll(async () => (await db.business.findUniqueOrThrow({ where: { id: people.id } })).logoUrl, { timeout: 20_000 }).not.toBe(before);
  const file = `public${(await db.business.findUniqueOrThrow({ where: { id: people.id } })).logoUrl}`;
  const size = fs.statSync(file).size;
  fs.rmSync(file);
  await db.business.update({ where: { id: people.id }, data: { logoUrl: null } });
  expect(size).toBe(png.length);
});

test("the whole system is as it was, and an owner cannot reach the switch", async ({ browser }) => {
  const page = await t.signIn(browser, "whole");
  await page.goto("/dashboard");
  const seen = await menu(page);
  expect(seen).toEqual(expect.arrayContaining(["/sales", "/accounting", "/inventory", "/customers", "/travel", "/certification"]));
  expect(seen).not.toContain("/accounting/payroll");
  for (const path of ["/sales", "/inventory/booths", "/travel", "/reports"]) {
    await page.goto(path);
    expect(new URL(page.url()).pathname).toBe(path);
  }
  const owner = await t.signIn(browser, "people");
  await owner.goto("/platform-admin");
  await expect(owner.getByText("Only these tools")).toHaveCount(0);
});

test("pictures to look at", async ({ browser }) => {
  test.skip(!process.env.SHOTS_DIR);
  const now = new Date();
  await db.rosterShift.create({ data: { businessId: people.id, branchId: people.branchId, staffId: people.staff.SALES, createdById: people.staff.OWNER, date: new Date(now.getFullYear(), now.getMonth(), now.getDate()), startTime: "09:00", endTime: "17:00" } });
  const owner = await t.signIn(browser, "people", "OWNER", 2);
  await owner.goto("/dashboard");
  await t.shot(owner, "people-computer", 1280, 800);
  await t.shot(owner, "people-phone", 390, 844);
  await owner.goto("/sales");
  await t.shot(owner, "not-included", 1280, 800);
  await owner.goto("/settings");
  await t.shot(owner, "settings", 1280, 800);
  await with_(shop.id, ["counter", "messages"]);
  const seller = await t.signIn(browser, "shop", "OWNER", 2);
  await seller.goto("/dashboard");
  await t.shot(seller, "shop-computer", 1280, 800);
  await t.shot(seller, "shop-phone", 390, 844);
});
