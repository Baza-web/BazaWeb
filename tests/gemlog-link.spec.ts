import { expect as baseExpect, test, type Browser, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/accounts";
import { openMenuSection } from "./support/menu";
import { TEST_ACCOUNTS, callAction, recordServerActions, setupGemLabFixtures, signedInPage, testDb, type GemLabFixtures } from "./support/gemlab";

/**
 * The "GemLog Marketplace" menu link: needs the server's GEMLOG_OS_URL, the business's
 * own switch (off by default), and a role that can see Certification. Start
 * the app and this suite with the same GEMLOG_OS_URL.
 */
const ADDRESS = (process.env.GEMLOG_OS_URL ?? "").trim();
const expect = baseExpect.configure({ timeout: 25_000 });
test.describe.configure({ mode: "serial", timeout: 180_000 });
test.skip(!ADDRESS, "start the app and this suite with GEMLOG_OS_URL set");

let fx: GemLabFixtures;
const set = (id: string, on: boolean) => testDb().business.update({ where: { id }, data: { showGemLogLink: on } });
const shown = async (id: string) => (await testDb().business.findUniqueOrThrow({ where: { id } })).showGemLogLink;
const link = (page: Page) => page.locator("aside, nav").getByRole("link", { name: /^GemLog Marketplace/, includeHidden: true });
const as = (browser: Browser, account: { email: string; password: string }) => signedInPage(browser, account, {});
const reset = async () => {
  await set(fx.businessA.id, false);
  await set(fx.businessB.id, false);
};

test.beforeAll(async () => {
  fx = await setupGemLabFixtures();
  await reset();
});
test.afterAll(reset);

test("an Owner switches it on; only Owner or Admin can, and only for their own business", async ({ browser }) => {
  const owner = await as(browser, DEMO_ACCOUNTS.OWNER);
  await expect(link(owner)).toHaveCount(0);
  const calls = recordServerActions(owner);
  await owner.goto("/settings", { waitUntil: "networkidle" });
  const box = owner.getByLabel("Show GemLog Marketplace in the menu");
  await expect(box).not.toBeChecked();
  await box.check();
  await owner.locator("form", { has: box }).getByRole("button", { name: "Save" }).click();
  await expect(owner.getByText("GemLog Marketplace is now in the menu.")).toBeVisible();
  await openMenuSection(owner, "Certificates & labs");
  await expect(link(owner)).toHaveAttribute("href", new URL(ADDRESS).toString());
  await expect(link(owner)).toHaveAttribute("target", "_blank");
  await expect(link(owner)).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link(owner)).toHaveAccessibleName("GemLog Marketplace (opens in a new tab)");
  expect(await shown(fx.businessB.id)).toBe(false);
  const action = calls.at(-1)!;
  await owner.context().close();

  for (const role of ["MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const) {
    await reset();
    const page = await as(browser, DEMO_ACCOUNTS[role]);
    expect((await callAction(page, action, action.body)).status, `${role} is refused`).toBe(500);
    expect(await shown(fx.businessA.id), `${role} changed nothing`).toBe(false);
    await page.context().close();
  }
  const other = await as(browser, TEST_ACCOUNTS.otherOwner);
  await callAction(other, action, action.body);
  expect(await shown(fx.businessA.id), "another business's Owner can't change ours").toBe(false);
  expect(await shown(fx.businessB.id)).toBe(true);
  await other.context().close();
  const admin = await as(browser, DEMO_ACCOUNTS.ADMIN);
  expect([200, 303]).toContain((await callAction(admin, action, action.body)).status);
  expect(await shown(fx.businessA.id)).toBe(true);
  await admin.context().close();
});

test("shown to the roles that can see Certification, and never to a business that left it off", async ({ browser }) => {
  await set(fx.businessA.id, true);
  await set(fx.businessB.id, false);
  for (const role of ["ADMIN", "MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const) {
    const page = await as(browser, DEMO_ACCOUNTS[role]);
    await expect(link(page), role).toHaveCount(role === "CRAFTSMAN" || role === "CREATIVE" ? 0 : 1);
    await page.context().close();
  }
  const other = await as(browser, TEST_ACCOUNTS.otherOwner);
  await expect(other.locator("aside, nav").getByRole("link", { name: "Certification", exact: true })).toBeVisible();
  await expect(link(other)).toHaveCount(0);
  await other.context().close();
});

test("the marketplace button under the menu is for a business that sells there, and never a second link", async ({ browser }) => {
  const { storefrontEnabled } = await testDb().business.findUniqueOrThrow({ where: { id: fx.businessA.id } });
  const sells = (on: boolean) => testDb().business.update({ where: { id: fx.businessA.id }, data: { storefrontEnabled: on } });
  const button = (page: Page) => page.locator("aside").getByRole("link", { name: "Go to the marketplace (opens in a new tab)" });
  try {
    await reset();
    await sells(false);
    const page = await as(browser, DEMO_ACCOUNTS.OWNER);
    await expect(page.locator("aside nav")).toBeVisible();
    await expect(button(page)).toHaveCount(0);
    await sells(true);
    await page.goto("/customers");
    await expect(button(page)).toHaveAttribute("href", new URL(ADDRESS).toString());
    await set(fx.businessA.id, true);
    await page.reload();
    await expect(link(page)).toHaveCount(1);
    await expect(button(page)).toHaveCount(0);
    await page.context().close();
  } finally {
    await sells(storefrontEnabled);
  }
});
