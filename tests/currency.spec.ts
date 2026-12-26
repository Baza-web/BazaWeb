import crypto from "node:crypto";
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DENIED_TEXT } from "./support/accounts";

/**
 * Money in more than one currency, through the real pages: the owner types a
 * rate, prices a stone in dollars, sells it in dollars, gets the rest later at
 * another rate — and the books still balance. Two throwaway shops, so the same
 * SKU and journal number in both proves they are counted per business.
 *
 * Public pages need TENANT_SUBDOMAIN_SUFFIX=.localhost, like marketplace.spec.ts.
 */
const prisma = new PrismaClient();
const run = crypto.randomBytes(3).toString("hex");
const password = `Cu!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const SKU = `CUR-${run}`;
const ids: Record<string, string> = {};
let addedRates = false;
let openedEarly: Page;

async function makeBusiness(key: "lanka" | "siam", currency: string) {
  const business = await prisma.business.create({
    data: { name: `Currency ${key} ${run}`, slug: `cur-${key}-${run}`, plan: "PRO", grantedFree: true, subdomainEnabled: true, storefrontEnabled: true, whatsappContactNumber: "66800000000", currency },
  });
  ids[key] = business.id;
  const branch = await prisma.branch.create({ data: { name: "Main", businessId: business.id } });
  ids[`${key}Branch`] = branch.id;
  await prisma.inventoryAttributeOption.create({ data: { businessId: business.id, kind: "GEMSTONE_TYPE", name: "Sapphire" } });
  const passwordHash = await bcrypt.hash(password, 10);
  for (const role of ["OWNER", "ADMIN", "SALES"] as const) {
    await prisma.staff.create({ data: { name: `${key} ${role}`, email: `${role}.${key}.${run}@example.com`.toLowerCase(), passwordHash, role, branchId: branch.id, businessId: business.id } });
  }
}

/** Signs in once per person: the server allows only so many sign-ins from one address. */
const signedIn: Record<string, Awaited<ReturnType<BrowserContext["storageState"]>>> = {};
async function signIn(browser: Browser, key: string, role = "owner") {
  const who = `${role}.${key}`;
  const page = await (await browser.newContext({ storageState: signedIn[who], deviceScaleFactor: process.env.CURRENCY_SHOTS_DIR ? 2 : 1 })).newPage();
  if (signedIn[who]) return page;
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', `${role}.${key}.${run}@example.com`);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  signedIn[who] = await page.context().storageState();
  return page;
}

/** Every table with a businessId, emptied for the test businesses until nothing is left that points at another row. */
async function removeTestBusinesses() {
  const made = await prisma.business.findMany({ where: { slug: { startsWith: "cur-" }, name: { startsWith: "Currency " } }, select: { id: true } });
  if (made.length === 0) return;
  const list = made.map((b) => `'${b.id}'`).join(",");
  const tables = await prisma.$queryRaw<{ table_name: string }[]>`SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'businessId'`;
  let left = tables.map((t) => t.table_name);
  for (let pass = 0; left.length > 0 && pass < 12; pass++) {
    const failed: string[] = [];
    for (const table of left) {
      await prisma.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "businessId" IN (${list})`).catch(() => failed.push(table));
    }
    left = failed;
  }
  await prisma.business.deleteMany({ where: { id: { in: made.map((b) => b.id) } } });
}

async function balanced(businessId: string) {
  const entries = await prisma.journalEntry.findMany({ where: { businessId }, include: { lines: { include: { account: true } } } });
  expect(entries.length).toBeGreaterThan(0);
  for (const e of entries) {
    const net = e.lines.reduce((sum, l) => sum + l.debit - l.credit, 0);
    expect(Math.abs(net), `${e.description} must balance`).toBeLessThan(0.005);
  }
  return entries;
}

async function saveRate(page: Page, currency: string, rate: string) {
  await page.goto("/settings");
  await page.getByLabel(`Your own rate: 1 ${currency} in`, { exact: false }).fill(rate);
  await page.getByRole("button", { name: `Save your own ${currency} rate` }).click();
  // The message, not just the number: the published rate can be the same number.
  await expect(page.getByText(new RegExp(`^1 ${currency} = ${rate} [A-Z]{3} is now used everywhere\\.$`))).toBeVisible();
}

/** Pictures for a person to look at, only when CURRENCY_SHOTS_DIR is set. */
async function shot(page: Page, name: string, width = 1280, height = 900) {
  const dir = process.env.CURRENCY_SHOTS_DIR;
  if (!dir) return;
  await page.setViewportSize({ width, height });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500); // the side menu slides away on a phone
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await removeTestBusinesses();
  await makeBusiness("lanka", "LKR");
  await makeBusiness("siam", "THB");
  if ((await prisma.exchangeRateDay.count()) === 0) {
    await prisma.exchangeRateDay.create({ data: { day: new Date("2026-12-23"), perUsd: { THB: 34.15, LKR: 333.56, EUR: 0.86 } } });
    addedRates = true;
  }
});

test.afterAll(async () => {
  await removeTestBusinesses();
  if (addedRates) await prisma.exchangeRateDay.deleteMany({ where: { day: new Date("2026-12-23") } });
  await prisma.$disconnect();
});

test("the owner chooses the books' currency until something is recorded, and types a rate", async ({ browser }) => {
  const page = await signIn(browser, "lanka");
  await page.goto("/settings");
  await page.getByLabel("Currency of your accounts").selectOption("EUR");
  await page.locator('form:has(#book-currency) button[type="submit"]').click();
  await expect(page.getByText("Your accounts are now in EUR.")).toBeVisible();
  await page.getByLabel("Currency of your accounts").selectOption("LKR");
  await page.locator('form:has(#book-currency) button[type="submit"]').click();
  await expect(page.getByText("Your accounts are now in LKR.")).toBeVisible();
  await saveRate(page, "USD", "300");
  expect(await prisma.businessExchangeRate.findMany({ where: { businessId: ids.lanka }, select: { currency: true, rate: true } })).toEqual([{ currency: "USD", rate: 300 }]);
  expect(await prisma.businessExchangeRate.count({ where: { businessId: ids.siam } }), "another shop's rates are untouched").toBe(0);
  await page.context().close();
  openedEarly = await signIn(browser, "siam");
  await openedEarly.goto("/settings");
  await shot(openedEarly, "1-settings");
  await shot(openedEarly, "1-settings-phone", 390, 844);
});

test("a stone is priced in dollars, and both shops can use the same SKU", async ({ browser }) => {
  for (const [key, currency, price] of [["lanka", "USD", "1000"], ["siam", "THB", "5000"]] as const) {
    const page = await signIn(browser, key);
    await page.goto("/inventory/new/gemstone");
    await page.fill('input[name="sku"]', SKU);
    await page.fill('input[name="name"]', `Sapphire ${run}`);
    await page.fill('input[name="caratWeight"]', "2");
    await page.selectOption('select[name="gemstoneType"]', "Sapphire");
    await page.selectOption('select[name="branchId"]', ids[`${key}Branch`]);
    await page.selectOption('select[name="priceCurrency"]', currency);
    await page.fill('input[name="costPrice"]', "100000");
    await page.fill('input[name="sellingPrice"]', price);
    if (key === "lanka") await expect(page.getByText("in your books at today's rate")).toBeVisible();
    if (key === "lanka") await shot(page, "2-gemstone-form");
    await page.locator('form:has(input[name="costPrice"]) button[type="submit"]').click();
    await expect.poll(() => prisma.inventoryItem.count({ where: { businessId: ids[key], sku: SKU } })).toBe(1);
    await page.context().close();
  }
  const item = await prisma.inventoryItem.findFirstOrThrow({ where: { businessId: ids.lanka, sku: SKU } });
  ids.stone = item.id;
  expect(item).toMatchObject({ priceCurrency: "USD", sellingPriceCurrency: 1000, sellingPrice: 300000 });
  expect(await prisma.inventoryItem.findFirstOrThrow({ where: { businessId: ids.siam, sku: SKU } })).toMatchObject({ priceCurrency: null, sellingPrice: 5000 });
});

test("a new rate changes the book value of the stone, not its price; saving the item unchanged changes neither", async ({ browser }) => {
  const page = await signIn(browser, "lanka");
  await saveRate(page, "USD", "310");
  const read = () => prisma.inventoryItem.findUniqueOrThrow({ where: { id: ids.stone }, select: { sellingPrice: true, sellingPriceCurrency: true, priceCurrency: true, tradePrice: true, tradePriceCurrency: true, name: true } });
  expect(await read()).toMatchObject({ sellingPrice: 310000, sellingPriceCurrency: 1000 });

  await page.goto(`/inventory/${ids.stone}`);
  await expect(page.getByText(/USD\s1,000\.00/).first()).toBeVisible();
  await expect(page.locator('select[name="priceCurrency"]')).toHaveValue("USD");
  await expect(page.locator('input[name="sellingPrice"]')).toHaveValue("1000");
  await page.fill('input[name="name"]', `Blue sapphire ${run}`);
  await page.locator('form:has(select[name="priceCurrency"]) button[type="submit"]').first().click();
  await expect.poll(async () => (await read()).name).toBe(`Blue sapphire ${run}`);
  expect(await read()).toMatchObject({ sellingPrice: 310000, sellingPriceCurrency: 1000, priceCurrency: "USD", tradePrice: null });
  await page.context().close();
});

test("visitors see the dollar price, an approximate one in their currency, and can change that", async ({ browser, baseURL }) => {
  await prisma.inventoryItem.update({ where: { id: ids.stone }, data: { visibility: "PUBLIC", publicShowPrice: true } });
  const url = `http://cur-lanka-${run}.localhost:${new URL(baseURL!).port}/shop`;
  const fromThailand = await (await browser.newContext({ extraHTTPHeaders: { "x-real-ip": "203.150.1.1" }, deviceScaleFactor: process.env.CURRENCY_SHOTS_DIR ? 2 : 1 })).newPage();
  await fromThailand.goto(url);
  await expect(fromThailand.getByText(/USD\s1,000\.00/).first()).toBeVisible();
  await expect(fromThailand.getByLabel("Show prices in")).toHaveValue("THB");
  await expect(fromThailand.getByText(/approx\.\s*THB/i).first()).toBeVisible();
  await shot(fromThailand, "3-shop-phone", 390, 844);
  await fromThailand.getByLabel("Show prices in").selectOption("USD");
  await expect(fromThailand.getByText(/approx\./i)).toHaveCount(0);
  await fromThailand.reload();
  await expect(fromThailand.getByLabel("Show prices in"), "remembered").toHaveValue("USD");
  // The converted book value is the shop's own business.
  expect(await fromThailand.content()).not.toContain("310,000");
  await fromThailand.context().close();
});

test("a dollar sale keeps its rate; the rest paid later at a better rate books the gain", async ({ browser }) => {
  const page = await signIn(browser, "lanka", "sales");
  await page.goto("/sales/new");
  await page.getByLabel("Currency the customer pays in").selectOption("USD");
  await expect(page.locator('input[name="exchangeRate"]')).toHaveValue("310");
  await page.getByRole("button", { name: "+ Add item" }).click();
  await expect(page.getByLabel("Price each in USD")).toHaveValue("1000");
  await page.fill('input[name="amountPaid"]', "400");

  // A slipped decimal is questioned, not saved.
  await page.fill('input[name="exchangeRate"]', "31");
  await expect(page.locator('input[name="rateConfirmed"]')).toBeVisible();
  await page.fill('input[name="exchangeRate"]', "300");
  await shot(page, "4-sale");
  await shot(page, "4-sale-phone", 390, 844);
  await page.locator('form:has(input[name="itemsJson"]) button[type="submit"]').click();
  await page.waitForURL((u) => /\/sales\/(?!new)/.test(u.pathname));

  const sale = await prisma.sale.findFirstOrThrow({ where: { businessId: ids.lanka } });
  expect(sale).toMatchObject({ currency: "USD", exchangeRate: 300, totalInCurrency: 1000, paidInCurrency: 400, total: 300000, amountPaid: 120000, paymentStatus: "PARTIAL" });
  await expect(page.getByText(/USD\s1,000\.00/).first()).toBeVisible();

  await page.getByLabel(/^Amount/).fill("600");
  await page.locator('input[name="exchangeRate"]').fill("315");
  await shot(page, "5-invoice");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect.poll(async () => (await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).paymentStatus).toBe("PAID");
  expect(await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).toMatchObject({ amountPaid: 300000, paidInCurrency: 1000, exchangeDifference: 9000 });

  const live = (await balanced(ids.lanka)).find((e) => e.saleId === sale.id)!;
  const gain = live.lines.find((l) => l.account.code === "4910");
  expect(gain).toMatchObject({ credit: 9000, debit: 0 });
  await page.context().close();
});

test("the second shop sells in its own currency, with its own journal numbers", async ({ browser }) => {
  const page = await signIn(browser, "siam", "sales");
  await page.goto("/sales/new");
  await page.getByRole("button", { name: "+ Add item" }).click();
  await page.getByRole("button", { name: "Paid in full" }).click();
  await page.locator('form:has(input[name="itemsJson"]) button[type="submit"]').click();
  await page.waitForURL((u) => /\/sales\/(?!new)/.test(u.pathname));
  const mine = await prisma.sale.findFirstOrThrow({ where: { businessId: ids.siam } });
  expect(mine).toMatchObject({ currency: null, exchangeRate: null, total: 5000, amountPaid: 5000, paymentStatus: "PAID" });
  const [a, b] = await Promise.all(["siam", "lanka"].map((k) => prisma.journalEntry.findFirstOrThrow({ where: { businessId: ids[k] }, orderBy: { createdAt: "asc" } })));
  expect(a.entryNumber, "each business numbers its own journal").toBe(b.entryNumber);
  await expect(page.getByText(/THB\s5,000\.00/).first()).toBeVisible();
  await balanced(ids.siam);
  await page.context().close();
});

test("once money is recorded the books' currency is fixed, even for a form opened before", async () => {
  // This form was loaded while the choice was still open (first test).
  await openedEarly.getByLabel("Currency of your accounts").selectOption("USD");
  await openedEarly.locator('form:has(#book-currency) button[type="submit"]').click();
  await expect(openedEarly.getByText("Your accounts stay in THB", { exact: false })).toBeVisible();
  expect((await prisma.business.findUniqueOrThrow({ where: { id: ids.siam } })).currency).toBe("THB");
  await expect(openedEarly.locator("#book-currency")).toHaveCount(0);
  await openedEarly.context().close();
});

test("only the owner reaches the rates: other roles are refused on the page and on the saved form itself", async ({ browser }) => {
  const owner = await signIn(browser, "lanka");
  for (const role of ["sales", "admin"]) {
    const blocked = await signIn(browser, "lanka", role);
    await blocked.goto("/settings");
    await expect(blocked.getByText(DENIED_TEXT)).toBeVisible();

    // The owner's open form, sent with this role's session.
    await owner.goto("/settings");
    const ownCookies = await owner.context().cookies();
    await owner.context().clearCookies();
    await owner.context().addCookies(await blocked.context().cookies());
    await owner.getByLabel("Your own rate: 1 USD in", { exact: false }).fill("1");
    await owner.getByRole("button", { name: "Save your own USD rate" }).click();
    await owner.waitForLoadState("networkidle");
    await owner.context().clearCookies();
    await owner.context().addCookies(ownCookies);
    expect((await prisma.businessExchangeRate.findFirstOrThrow({ where: { businessId: ids.lanka, currency: "USD" } })).rate, role).toBe(310);
    await blocked.context().close();
  }
  await owner.context().close();
});

test("the daily rates job refuses callers without the token", async ({ request }) => {
  for (const url of ["/api/cron/exchange-rates", "/api/cron/exchange-rates?token=wrong"]) {
    expect([403, 500]).toContain((await request.get(url)).status()); // 500 = no CRON_TOKEN configured at all
  }
  test.skip(!process.env.CRON_TOKEN || !process.env.EXCHANGE_RATE_URL, "needs CRON_TOKEN and a rates file to read");
  const before = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: ids.stone } });
  const res = await request.get(`/api/cron/exchange-rates?token=${encodeURIComponent(process.env.CRON_TOKEN!)}`);
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, day: expect.stringMatching(/^\d{4}-\d\d-\d\d/) });
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: ids.stone } })).sellingPrice, "sold stones keep their value").toBe(before.sellingPrice);
});
