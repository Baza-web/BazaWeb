import { test, expect, type Page } from "@playwright/test";
import { DENIED_TEXT } from "./support/accounts";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Opening balances (src/lib/openingBalances.ts): the accountant fills in every
 * account in one list, adds the ones that are missing, and can save again;
 * each save posts only what changed. And who must not get in.
 */
const db = testDb();
const t = throwaway("opening", db);
let books: Awaited<ReturnType<typeof t.makeBusiness>>;
let other: Awaited<ReturnType<typeof t.makeBusiness>>;
let page: Page;
let save: RecordedAction;
let add: RecordedAction;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  await t.removeAll();
  books = await t.makeBusiness("books", ["ACCOUNTANT", "SALES"], { name: `Books ${t.run}`, currency: "LKR" });
  other = await t.makeBusiness("other", ["ACCOUNTANT"], { name: `Other books ${t.run}`, currency: "LKR" });
  page = await t.signIn(browser, "books", "ACCOUNTANT");
});

test.afterAll(async () => {
  await t.removeAll();
  await db.$disconnect();
});

const box = (name: string, side: "Debit" | "Credit") => page.getByLabel(`${side}, ${name}`, { exact: true });
const entries = () => db.journalEntry.findMany({ where: { businessId: books.id, reference: "OPENING-BALANCES" }, orderBy: { entryNumber: "asc" }, include: { lines: { include: { account: true } } } });
const linesOf = (e: Awaited<ReturnType<typeof entries>>[number]) => Object.fromEntries(e.lines.map((l) => [l.account.name, l.debit - l.credit]));

async function addAccount(name: string, kind: "Assets" | "Liabilities" | "Equity", code = "") {
  await page.getByLabel("Account name").fill(name);
  await page.getByLabel("Kind").selectOption({ label: kind });
  await page.getByLabel("Number (if you have one)").fill(code);
  await page.getByRole("button", { name: "Add account" }).click();
}

test("missing accounts are added on the page, and what was typed stays", async () => {
  const calls = recordServerActions(page);
  await page.goto("/accounting/opening-balances", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Opening balances", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saved so far" })).toHaveCount(0);
  // The standard accounts are there without anybody setting them up first; income and expenses are not.
  await expect(box("Accounts Payable", "Credit")).toBeVisible();
  await expect(page.getByText("Jewelry Sales")).toHaveCount(0);

  await box("Cash", "Debit").fill("150,000.50");
  await addAccount("GB Payables", "Liabilities");
  await expect(page.getByText("Added 2910 GB Payables. It is in the list below.")).toBeVisible();
  add = calls.at(-1)!;
  await expect(box("GB Payables", "Credit")).toBeVisible();
  await expect(box("Cash", "Debit"), "typing is not lost when an account is added").toHaveValue("150,000.50");

  await addAccount("Stated Capital", "Equity", "3050");
  await expect(page.getByText("Added 3050 Stated Capital. It is in the list below.")).toBeVisible();
  await addAccount("gb payables", "Liabilities");
  await expect(page.getByText("There is an account called gb payables already. Look for it in the list below.")).toBeVisible();
  await addAccount("Another One", "Liabilities", "2910");
  await expect(page.getByText(/Number 2910 is taken/)).toBeVisible();
  expect(await db.account.count({ where: { businessId: books.id, isSystem: false } })).toBe(2);
});

test("the list is saved as one entry, and a difference goes where the page said", async () => {
  await box("Bank", "Debit").fill("2000000");
  await box("Inventory", "Debit").fill("5,000,000");
  await box("GB Payables", "Credit").fill("1250000");
  await box("Stated Capital", "Credit").fill("5000000");
  await expect(page.locator('[data-total="debit"]')).toHaveText("LKR 7,150,000.50");
  await expect(page.locator('[data-total="credit"]')).toHaveText("LKR 6,250,000.00");
  await expect(page.getByText("Not yet: the debits are LKR 900,000.50 more. If you save like this, that amount goes to 3000 Owner's Capital as a credit, so that the books balance.")).toBeVisible();

  // Both sides for one account is a mistake, named at that account.
  await box("Bank", "Credit").fill("5");
  await page.getByRole("button", { name: "Save opening balances" }).click();
  await expect(page.locator('form p[role="alert"]')).toHaveText("Bank has a debit and a credit. Keep one and empty the other.");
  expect(await entries()).toHaveLength(0);
  await box("Bank", "Credit").fill("");

  const calls = recordServerActions(page);
  await page.getByLabel("These balances are from").fill("2026-04-01");
  await page.getByRole("button", { name: "Save opening balances" }).click();
  await page.waitForURL("**/accounting/opening-balances?saved=JE-000001");
  save = calls.at(-1)!;
  await expect(page.getByText("Saved as journal entry JE-000001.")).toBeVisible();
  await expect(page.getByText("Yes. Debits and credits are the same.")).toBeVisible();
  await expect(box("Owner's Capital", "Credit")).toHaveValue("900,000.50");
  await expect(box("Bank", "Debit")).toHaveValue("2,000,000.00");
  await expect(page.getByLabel("These balances are from")).toHaveValue("2026-04-01");

  const [first] = await entries();
  expect(first.date.toISOString().slice(0, 10)).toBe("2026-04-01");
  expect(linesOf(first)).toEqual({ Cash: 150000.5, Bank: 2000000, Inventory: 5000000, "GB Payables": -1250000, "Stated Capital": -5000000, "Owner's Capital": -900000.5 });
});

test("saving again posts only the change; nothing changed posts nothing", async () => {
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.locator('form p[role="alert"]')).toHaveText("Nothing has changed since these balances were last saved.");

  await addAccount("Director's Account", "Equity");
  await expect(box("Director's Account", "Credit")).toBeVisible();
  await box("Bank", "Debit").fill("2,100,000.00");
  await box("Director's Account", "Credit").fill("100000");
  await expect(page.getByText("Yes. Debits and credits are the same.")).toBeVisible();
  await page.getByRole("button", { name: "Save the changes" }).click();
  await page.waitForURL("**/accounting/opening-balances?saved=JE-000002");
  const all = await entries();
  expect(all).toHaveLength(2);
  expect(all[1].description).toBe("Opening balances: change");
  expect(linesOf(all[1])).toEqual({ Bank: 100000, "Director's Account": -100000 });
  await expect(page.getByRole("heading", { name: "Saved so far" })).toBeVisible();

  // The other reports read the same ledger.
  await page.goto("/accounting/trial-balance?asOf=2026-04-01", { waitUntil: "networkidle" });
  await expect(page.getByText("GB Payables")).toBeVisible();
  await expect(page.getByText("LKR 2,100,000.00").first()).toBeVisible();
});

test("a closed period says so, and a phone shows the page without sideways scrolling", async () => {
  await db.business.update({ where: { id: books.id }, data: { accountingLockedThrough: new Date("2026-06-30") } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/accounting/opening-balances", { waitUntil: "networkidle" });
  await box("Cash", "Debit").fill("1");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.locator('form p[role="alert"]')).toContainText("closed accounting period");
  expect(await entries()).toHaveLength(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const input of [box("Cash", "Debit"), page.getByRole("button", { name: "Save the changes" }), page.getByRole("button", { name: "Add account" })]) {
    expect((await input.boundingBox())!.height, "big enough for a finger").toBeGreaterThanOrEqual(44);
  }
  await t.shot(page, "opening-balances-phone", 390, 844);
  await db.business.update({ where: { id: books.id }, data: { accountingLockedThrough: null } });
  await page.goto("/accounting/opening-balances", { waitUntil: "networkidle" });
  await t.shot(page, "opening-balances", 1280, 900);
});

test("staff without the accounting right get nothing, and another business can't touch these books", async ({ browser }) => {
  const sales = await t.signIn(browser, "books", "SALES");
  await sales.goto("/accounting/opening-balances");
  await expect(sales.getByText(DENIED_TEXT)).toBeVisible();
  await expect(sales.getByLabel("Account name")).toHaveCount(0);
  // The same calls the accountant made, sent with the salesperson's session.
  const cash = await db.account.findFirstOrThrow({ where: { businessId: books.id, code: "1000" } });
  const grown = save.body.replace(new RegExp(`(name="[^"]*d:${cash.id}"\\r\\n\\r\\n)[^\\r]*`), "$1999999");
  expect(grown, "the replayed call really asks for a change").toContain("999999");
  expect((await callAction(sales, save, grown)).text).toContain(DENIED_TEXT);
  expect((await callAction(sales, add, add.body.replace("GB Payables", "Sneaked In"))).text).toContain(DENIED_TEXT);

  // Another business's accountant, sending this business's boxes: they are not that business's accounts, so nothing is posted anywhere.
  const stranger = await t.signIn(browser, "other", "ACCOUNTANT");
  await stranger.goto("/accounting/opening-balances", { waitUntil: "networkidle" });
  await callAction(stranger, save, grown);
  expect(await entries()).toHaveLength(2);
  expect(await db.journalEntry.count({ where: { businessId: other.id } })).toBe(0);
  expect(await db.account.count({ where: { businessId: books.id, name: "Sneaked In" } })).toBe(0);
  await sales.context().close();
  await stranger.context().close();
});
