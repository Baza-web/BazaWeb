import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";
import { openMenuSection } from "./support/menu";
import { throwaway } from "./support/throwaway";

/**
 * What clients pay the platform owner: writing down a price and a payment, who
 * is late, receipts, and who may see it. Needs the app started with
 * PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>.
 */
const db = testDb();
const tw = throwaway("money-test", db);
const REFUSED = "You don't have access to this page.";
const NAME = `Money test ${tw.run}`;
const day = (offset: number) => new Date(Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date())}T00:00:00Z`) + offset * 86_400_000);
const value = (d: Date) => d.toISOString().slice(0, 10);

test.describe.configure({ mode: "serial" });
test.use({ deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 });
let owner: Page;
let clientId = "";

async function clean() {
  const mine = { client: { name: { startsWith: "Money test " } } };
  await db.clientFeePayment.deleteMany({ where: { fee: mine } });
  await db.clientFee.deleteMany({ where: mine });
  await db.platformClient.deleteMany({ where: { name: { startsWith: "Money test " } } });
  await tw.removeAll();
}
test.beforeAll(async ({ browser }) => {
  await clean();
  const shop = await tw.makeBusiness("shop", ["OWNER"], { name: NAME });
  clientId = (await db.platformClient.create({ data: { name: NAME, contactName: "Amaya", phone: "+94 77 000 0000", email: "amaya@example.com", businessId: shop.id } })).id;
  owner = await (await browser.newContext({ deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 })).newPage();
  await loginAs(owner, "OWNER");
  await owner.goto("/platform-admin/money");
  test.skip(await owner.getByText(REFUSED).isVisible(), "the demo Owner isn't a platform admin here (PLATFORM_SUPERADMIN_EMAILS)");
});
test.afterAll(clean);

const card = (what: string) => owner.getByRole("article", { name: what });
const openClient = () => owner.goto(`/platform-admin/clients/${clientId}#pays`, { waitUntil: "networkidle" });
async function addPrice(what: string, amount: string, currency: string, first: Date, every = "MONTH") {
  const save = owner.getByRole("button", { name: "Save the price" });
  if (!(await save.isVisible())) await owner.getByText(/^(Write down a price|Add another price)$/).click();
  await owner.locator("#new-fee-what").fill(what);
  await owner.locator("#new-fee-amount").fill(amount);
  await owner.locator("#new-fee-currency").selectOption(currency);
  await owner.locator("#new-fee-every").selectOption(every);
  await owner.locator("#new-fee-first").fill(value(first));
  await save.click();
}

test("a price: wrong amounts are explained; the right one shows as late, with a reminder", async () => {
  await openClient();
  await addPrice("Books That Never Sleep", "twelve", "LKR", day(-3));
  await expect(owner.getByRole("alert").filter({ hasText: "Write the amount as a number" })).toBeVisible();
  await expect(owner.locator("#new-fee-what")).toHaveValue("Books That Never Sleep");
  await addPrice("Books That Never Sleep", "12,500", "LKR", day(-3));
  const books = card("Books That Never Sleep");
  await expect(books).toContainText("LKR 12,500.00 a month");
  await expect(books).toContainText("Late by 3 days");
  const href = await books.getByRole("link", { name: "Remind on WhatsApp" }).getAttribute("href");
  expect(href).toContain("https://wa.me/94770000000?text=");
  expect(decodeURIComponent(href!)).toMatch(/Hello Amaya.*LKR\s12,500\.00/); // a space that can't break

  await addPrice("Setting it up", "100", "USD", day(20), "ONCE");
  await expect(card("Setting it up")).toContainText("USD 100.00 one time");
});

test("the page of everyone, and the menu, show who is late", async () => {
  await owner.goto("/platform-admin/money", { waitUntil: "networkidle" });
  const late = owner.getByRole("region", { name: "Late" });
  await expect(late.locator("li", { hasText: NAME })).toContainText("Late by 3 days");
  await expect(owner.getByRole("region", { name: "Nothing due yet" }).locator("li", { hasText: NAME })).toContainText("Setting it up");
  await tw.shot(owner, "money-late", 390, 844);
  await owner.setViewportSize({ width: 1280, height: 900 });
  await owner.goto("/dashboard", { waitUntil: "networkidle" });
  await openMenuSection(owner, "SaaS Business");
  await owner.locator("#sidebar-saas").getByRole("link", { name: /^Money from clients \(\d+ late\)$/ }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Money from clients" })).toBeVisible();
});

test("a payment moves the next due day; two at once are written down once", async ({ browser }) => {
  await openClient();
  // The same page open twice, as on a phone and a computer.
  const second = await (await browser.newContext({ storageState: await owner.context().storageState() })).newPage();
  await second.goto(`/platform-admin/clients/${clientId}#pays`, { waitUntil: "networkidle" });
  for (const page of [owner, second]) await page.getByRole("article", { name: "Books That Never Sleep" }).getByText("They paid", { exact: true }).click();
  const books = card("Books That Never Sleep");

  await books.getByLabel("Day it arrived").evaluate((el: HTMLInputElement) => el.removeAttribute("max"));
  await books.getByLabel("Day it arrived").fill(value(day(2)));
  await books.getByRole("button", { name: "Save the payment" }).click();
  await expect(books.getByRole("alert")).toContainText("can't be in the future");
  await books.getByLabel("Day it arrived").fill(value(day(0)));
  await books.getByLabel("Pays for").selectOption("2");
  await books.getByLabel(/^Amount that arrived/).fill("25000");
  await books.getByLabel(/^Note/).fill("private note");
  await books.getByRole("button", { name: "Save the payment" }).click();
  await expect(books).toContainText("Payments (1)");
  await expect(books).toContainText(/Next \d/);

  const theirs = second.getByRole("article", { name: "Books That Never Sleep" });
  await theirs.getByRole("button", { name: "Save the payment" }).click();
  await expect(theirs.getByRole("alert")).toContainText("A payment was just written down");
  const fee = await db.clientFee.findFirstOrThrow({ where: { clientId, what: "Books That Never Sleep" }, include: { payments: true } });
  expect(fee.payments.map((p) => [p.amount, p.periods])).toEqual([[25000, 2]]);

  // Paid: how often and the first day are fixed now, the price isn't.
  await books.getByText("Change or end").click();
  await expect(books.getByLabel("First payment due")).toHaveCount(0);
  await books.locator(`#edit-${fee.id}-amount`).fill("15000");
  await books.getByRole("button", { name: "Save the change" }).click();
  await expect(books).toContainText("LKR 15,000.00 a month");
  await expect(books).toContainText("LKR 25,000.00"); // what arrived stays what it was
});

test("the receipt: what it says, and nothing private", async () => {
  await openClient();
  await tw.shot(owner, "money-client", 1280, 1400);
  await card("Books That Never Sleep").getByRole("link", { name: /^Receipt R-\d{5}$/ }).click();
  await owner.waitForURL(/\/receipts\//);
  const receipt = owner.getByRole("article");
  await expect(receipt).toContainText(NAME);
  await expect(receipt).toContainText("LKR 25,000.00");
  await expect(receipt).toContainText("Books That Never Sleep");
  await expect(receipt).toContainText("Time paid for");
  await expect(receipt).not.toContainText("private note");
  await expect(owner.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  await tw.shot(owner, "money-receipt", 1000, 800);
  await owner.emulateMedia({ media: "print" });
  await expect(owner.getByText("Back to my business")).toBeHidden();
  await expect(owner.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  await expect(receipt).toBeVisible();
  await owner.emulateMedia({ media: null });
});

test("the Excel file has the payment; totals keep currencies apart", async () => {
  await openClient();
  const setup = card("Setting it up");
  await setup.getByText("They paid", { exact: true }).click();
  await setup.getByRole("button", { name: "Save the payment" }).click();
  await expect(setup.locator(".badge").first()).toHaveText("Paid");

  await owner.goto("/platform-admin/money", { waitUntil: "networkidle" });
  const months = owner.getByRole("region", { name: "What arrived, month by month" });
  await expect(months).toContainText("LKR");
  await expect(months).toContainText("USD");
  await tw.shot(owner, "money-all", 1280, 1100);
  const response = await owner.request.get("/platform-admin/money/download");
  expect(response.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await response.body()) as unknown as ArrayBuffer);
  const rows: unknown[][] = [];
  book.worksheets[0].eachRow((r) => rows.push((r.values as unknown[]).slice(1)));
  const mine = rows.filter((r) => r[2] === NAME);
  expect(mine.map((r) => [r[3], r[5], r[6]])).toEqual([
    ["Books That Never Sleep", "LKR", 25000],
    ["Setting it up", "USD", 100],
  ]);
});

test("cancelling a payment makes it late again and keeps the receipt number; ending stops asking", async () => {
  await openClient();
  const books = card("Books That Never Sleep");
  await books.getByText(/^Cancel the newest payment/).click();
  await books.getByLabel("Why").fill("Typed on the wrong client");
  await books.getByRole("button", { name: "Cancel this payment" }).click();
  await expect(books).toContainText("Late by 3 days");
  await expect(books).toContainText("Cancelled: Typed on the wrong client");
  await books.getByRole("link", { name: /^Receipt/ }).click();
  await expect(owner.getByText("This is not a valid receipt")).toBeVisible();
  await expect(owner.getByRole("button", { name: "Print or save as PDF" })).toHaveCount(0);

  await openClient();
  await books.getByText("Change or end").click();
  await expect(books.getByRole("button", { name: "Delete this price" })).toHaveCount(0);
  await books.getByRole("button", { name: "End it today" }).click();
  await expect(books).toContainText("Ended");
  await expect(books.getByText("They paid", { exact: true })).toHaveCount(0);
  await expect(books.getByRole("link", { name: "Remind on WhatsApp" })).toHaveCount(0);
  await books.getByText("Open again", { exact: true }).click();
  await books.getByRole("button", { name: "Open it again" }).click();
  await expect(books).toContainText("Late by 3 days");
});

test("a client with a price can't disappear; a price with nothing paid can be deleted", async () => {
  await openClient();
  await addPrice("Typing mistake", "1", "USD", day(5));
  const wrong = card("Typing mistake");
  await wrong.getByText("Change or end").click();
  await wrong.getByRole("button", { name: "Delete this price" }).click();
  await expect(wrong).toHaveCount(0);
  await expect(db.platformClient.delete({ where: { id: clientId } })).rejects.toThrow();
});

test("nobody else: another business's Owner, staff and strangers are refused, on the pages, the file and the actions", async ({ browser }) => {
  const payment = await db.clientFeePayment.findFirstOrThrow({ where: { fee: { clientId } } });
  const paths = ["/platform-admin/money", `/platform-admin/money/receipts/${payment.id}`];
  const theirs = await tw.signIn(browser, "shop", "OWNER");
  const manager = await (await browser.newContext()).newPage();
  await loginAs(manager, "MANAGER");
  for (const page of [theirs, manager]) {
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByText(REFUSED)).toBeVisible();
      await expect(page.getByText("Books That Never Sleep")).toHaveCount(0);
    }
    expect((await page.request.get("/platform-admin/money/download")).status()).toBe(403);
    await page.goto("/dashboard");
    await expect(page.locator("aside")).not.toContainText("Money from clients");
  }
  const nobody = await (await browser.newContext()).newPage();
  for (const path of paths) {
    await nobody.goto(path);
    await expect(nobody).toHaveURL(/\/login/);
  }
  expect((await nobody.request.get("/platform-admin/money/download")).status()).toBe(401);

  // The owner's open page, sent with the shop owner's sign-in: refused on the action itself.
  const page = await (await browser.newContext({ storageState: await owner.context().storageState() })).newPage();
  await page.goto(`/platform-admin/clients/${clientId}#pays`, { waitUntil: "networkidle" });
  const before = await db.clientFeePayment.count();
  await page.context().clearCookies();
  await page.context().addCookies(await theirs.context().cookies());
  const books = page.getByRole("article", { name: "Books That Never Sleep" });
  await books.getByText("They paid", { exact: true }).click();
  await books.getByRole("button", { name: "Save the payment" }).click();
  await expect(books.getByRole("alert")).toContainText("didn't go through");
  expect(await db.clientFeePayment.count()).toBe(before);
});

test("it fits a phone", async () => {
  await owner.setViewportSize({ width: 360, height: 800 });
  const payment = await db.clientFeePayment.findFirstOrThrow({ where: { fee: { clientId } } });
  for (const path of ["/platform-admin/money", `/platform-admin/clients/${clientId}`, `/platform-admin/money/receipts/${payment.id}`]) {
    await owner.goto(path, { waitUntil: "networkidle" });
    expect(await owner.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
  }
  await openClient();
  await tw.shot(owner, "money-client-phone", 390, 844);
});
