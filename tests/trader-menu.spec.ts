import { expect as baseExpect, test, type Browser, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/accounts";
import { TEST_ACCOUNTS, callAction, recordServerActions, setupGemLabFixtures, signedInPage, testDb, type GemLabFixtures } from "./support/gemlab";

/** The short menu for gem traders, and each business's own name on the browser tab and home screen. */
const expect = baseExpect.configure({ timeout: 25_000 });
test.describe.configure({ mode: "serial", timeout: 180_000 });

const SHOTS = process.env.SHOTS_DIR;
const NEW_NAME = "Short Menu Test Gems";
const NEW_SLUG = "short-menu-test-gems";
let fx: GemLabFixtures;
const set = (id: string, on: boolean) => testDb().business.update({ where: { id }, data: { simpleMenu: on } });
const isShort = async (id: string) => (await testDb().business.findUniqueOrThrow({ where: { id } })).simpleMenu;
const menu = (page: Page) => page.locator("aside nav");
const entry = (page: Page, name: string) => menu(page).getByRole("link", { name, exact: true });
const as = (browser: Browser, account: { email: string; password: string }, options = {}) => signedInPage(browser, account, options);

/** Only the business this file creates, by its exact slug. */
async function removeNewBusiness() {
  const made = await testDb().business.findUnique({ where: { slug: NEW_SLUG } });
  if (!made) return;
  await testDb().staff.deleteMany({ where: { businessId: made.id } });
  await testDb().branch.deleteMany({ where: { businessId: made.id } });
  await testDb().business.delete({ where: { id: made.id } });
}
const reset = async () => {
  await set(fx.businessA.id, false);
  await set(fx.businessB.id, false);
  await removeNewBusiness();
};

test.beforeAll(async () => {
  fx = await setupGemLabFixtures();
  await reset();
});
test.afterAll(reset);

test("an Owner chooses the short menu; nobody else can, and only for their own business", async ({ browser }) => {
  const owner = await as(browser, DEMO_ACCOUNTS.OWNER);
  const fullMenu = await menu(owner).getByRole("link", { includeHidden: true }).allTextContents();
  // Links to the platform owner's other systems have their own section in both menus, and it grows.
  const ownPages = (all: Element[]) => all.filter((l) => /^\/(?!platform-admin)/.test(l.getAttribute("href") ?? "") && (l as HTMLElement).checkVisibility({ visibilityProperty: true })).length;
  const allPages = await menu(owner).locator('a[href^="/"]:not([href^="/platform-admin"])').count();
  await expect(menu(owner).getByRole("button", { name: "More" })).toHaveCount(0);

  const calls = recordServerActions(owner);
  await owner.goto("/settings", { waitUntil: "networkidle" });
  await expect(owner.getByRole("radio", { name: /^Full menu/ })).toBeChecked();
  const short = owner.getByRole("radio", { name: /^Short menu/ });
  await short.check();
  await owner.locator("form", { has: short }).getByRole("button", { name: "Save" }).click();
  await expect(owner.getByText("The short menu is on.")).toBeVisible();

  for (const name of ["Dashboard", "Inventory", "Marketplace", "Where is my stock", "Booths", "Certification", "Customers", "Settings"]) {
    await expect(entry(owner, name), name).toBeVisible();
  }
  for (const name of ["Leave", "Tasks", "Accounting"]) await expect(entry(owner, name), name).toBeHidden();
  expect(await menu(owner).locator("a").evaluateAll(ownPages)).toBeLessThan(allPages / 2);
  if (SHOTS) await owner.screenshot({ path: `${SHOTS}/short-menu.png` });

  // Everything else is one tap away, and works from the keyboard.
  const more = menu(owner).getByRole("button", { name: "More" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.focus();
  await owner.keyboard.press("Enter");
  await expect(entry(owner, "Accounting")).toBeVisible();
  const nowShown = await menu(owner).getByRole("link").allTextContents();
  expect(fullMenu.filter((name) => !nowShown.includes(name)), "no page was lost").toEqual([]);
  if (SHOTS) await owner.screenshot({ path: `${SHOTS}/short-menu-more.png` });
  await menu(owner).getByRole("button", { name: "Less" }).click();
  await expect(entry(owner, "Accounting")).toBeHidden();

  // On a page that lives under "More", the menu opens by itself.
  await owner.goto("/accounting", { waitUntil: "networkidle" });
  await expect(entry(owner, "Accounting")).toBeVisible();
  await owner.goto("/inventory/marketplace", { waitUntil: "networkidle" });
  await expect(entry(owner, "Accounting")).toBeHidden();

  expect(await isShort(fx.businessB.id)).toBe(false);
  const action = calls.at(-1)!;
  await owner.context().close();

  for (const role of ["MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const) {
    await set(fx.businessA.id, false);
    const page = await as(browser, DEMO_ACCOUNTS[role]);
    expect((await callAction(page, action, action.body)).status, `${role} is refused`).toBe(500);
    expect(await isShort(fx.businessA.id), `${role} changed nothing`).toBe(false);
    await page.context().close();
  }
  const other = await as(browser, TEST_ACCOUNTS.otherOwner);
  await callAction(other, action, action.body);
  expect(await isShort(fx.businessA.id), "another business's Owner can't change ours").toBe(false);
  expect(await isShort(fx.businessB.id)).toBe(true);
  await other.context().close();
});

test("the short menu gives nobody a page they couldn't open before", async ({ browser }) => {
  await set(fx.businessA.id, true);
  const page = await as(browser, DEMO_ACCOUNTS.CRAFTSMAN);
  await expect(entry(page, "Marketplace")).toHaveCount(0);
  await expect(entry(page, "Settings")).toHaveCount(0);
  await page.goto("/inventory/marketplace", { waitUntil: "networkidle" });
  await expect(page.getByText("You don't have access to this page.")).toBeVisible();
  await page.context().close();
});

test("on a phone the short menu opens and closes", async ({ browser }) => {
  await set(fx.businessA.id, true);
  const page = await as(browser, DEMO_ACCOUNTS.OWNER, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto("/inventory", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(entry(page, "Booths")).toBeInViewport();
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/short-menu-phone.png` });
  await entry(page, "Booths").click();
  await expect(page).toHaveURL(/\/inventory\/booths/);
  await page.context().close();
});

test("each business sees its own name on the tab and home screen", async ({ browser, request }) => {
  for (const [account, id] of [[DEMO_ACCOUNTS.OWNER, fx.businessA.id], [TEST_ACCOUNTS.otherOwner, fx.businessB.id]] as const) {
    const business = await testDb().business.findUniqueOrThrow({ where: { id } });
    const page = await as(browser, account);
    await expect(page).toHaveTitle(business.name);
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = await (await request.get(href!)).json();
    expect(manifest.name).toBe(business.name);
    expect(manifest.start_url).toBe("/dashboard");
    for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
    await page.context().close();
  }
  expect((await request.get("/app-manifest/no-such-business")).status()).toBe(404);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/login");
  await expect(visitor).toHaveTitle("Sign in to GemLog OS");
  await visitor.context().close();
});

test("a gem trader created on Platform admin starts with the short menu", async ({ browser }) => {
  const admin = await as(browser, DEMO_ACCOUNTS.OWNER);
  await admin.goto("/platform-admin", { waitUntil: "networkidle" });
  test.skip(await admin.getByText("You don't have access to this page.").isVisible(), "the demo Owner isn't a platform admin here (PLATFORM_SUPERADMIN_EMAILS)");
  const form = admin.locator("form", { has: admin.getByLabel("What they are") });
  await form.locator('[name="businessName"]').fill(NEW_NAME);
  await form.locator('[name="ownerEmail"]').fill("short.menu.owner@example.com");
  await form.locator('[name="ownerPassword"]').fill(`Trader-${Date.now()}-x`);
  await form.getByLabel("What they are").selectOption("TRADER");
  await form.getByLabel("Currency of their accounts").selectOption("THB");
  if (SHOTS) await form.screenshot({ path: `${SHOTS}/create-business.png` });
  await form.getByRole("button", { name: "Create business" }).click();
  await expect(admin.getByText(`"${NEW_NAME}" created.`)).toBeVisible();
  const made = await testDb().business.findUniqueOrThrow({ where: { slug: NEW_SLUG } });
  expect(made).toMatchObject({ simpleMenu: true, currency: "THB" });
  await admin.context().close();
});
