import fs from "node:fs";
import path from "node:path";
import { expect as baseExpect, test, type Browser, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/accounts";
import { openMenuSection } from "./support/menu";
import { TEST_ACCOUNTS, callAction, recordServerActions, setupGemLabFixtures, signedInPage, testDb, type GemLabFixtures } from "./support/gemlab";

/**
 * The "Gem Research Lab" menu link — a plain link out to the lab's own staff
 * system. It must show only when ALL of these hold:
 *
 *   - the server has a valid GEMLAB_STAFF_APP_URL,
 *   - the business has switched it on in Settings (off by default),
 *   - the person can see Certification (canViewCertification).
 *
 * Needs no lab and no key. Give this process the same GEMLAB_STAFF_APP_URL
 * the app was started with; with it unset (as in CI) only the last test
 * runs — "no address configured → no link, nothing breaks".
 *
 *   GEMLAB_STAFF_APP_URL=http://localhost:3001 npx playwright test tests/gemlab-lab-link.spec.ts --workers=1
 */

const LAB_URL = (process.env.GEMLAB_STAFF_APP_URL ?? "").trim();
const SHOTS = process.env.GEMLAB_SCREENSHOT_DIR ?? path.join("test-results", "gemlab");
const LINK_NAME = /^Gem Research Lab/;

// A dev server compiles pages and actions on first use, so allow more than the default 5 s.
const expect = baseExpect.configure({ timeout: 25_000 });

test.describe.configure({ mode: "serial", timeout: 180_000 });

let fx: GemLabFixtures;

const setSwitch = (businessId: string, on: boolean) =>
  testDb().business.update({ where: { id: businessId }, data: { showGemLabStaffLink: on } });
const switchOf = async (businessId: string) =>
  (await testDb().business.findUniqueOrThrow({ where: { id: businessId } })).showGemLabStaffLink;

const signedIn = (browser: Browser, account: { email: string; password: string }, options: { deviceScaleFactor?: number } = {}) =>
  signedInPage(browser, account, options);

// Closed sections count too: "no link" must mean none, not one that is folded away.
const sidebarLink = (page: Page) => page.locator("aside, nav").getByRole("link", { name: LINK_NAME, includeHidden: true });

test.beforeAll(async () => {
  fx = await setupGemLabFixtures();
  await setSwitch(fx.businessA.id, false);
  await setSwitch(fx.businessB.id, false);
});

test.afterAll(async () => {
  await setSwitch(fx.businessA.id, false);
  await setSwitch(fx.businessB.id, false);
});

test.describe("with the lab system's address configured", () => {
  test.skip(!LAB_URL, "start the app and this suite with GEMLAB_STAFF_APP_URL set");

  test("off by default; an Owner switches it on in Settings and the link appears", async ({ browser }) => {
    const page = await signedIn(browser, DEMO_ACCOUNTS.OWNER, { deviceScaleFactor: 2 });
    await page.goto("/certification", { waitUntil: "networkidle" });
    await expect(sidebarLink(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Open lab system/ })).toHaveCount(0);

    await page.goto("/settings", { waitUntil: "networkidle" });
    const box = page.getByLabel("Show Gem Research Lab system in the menu");
    await expect(box).not.toBeChecked();
    await expect(page.getByText("Lab staff sign in there with their lab account")).toBeVisible();
    await box.check();
    fs.mkdirSync(SHOTS, { recursive: true });
    await page
      .locator("div.card", { has: page.getByRole("heading", { name: "Gem labs" }) })
      .screenshot({ path: path.join(SHOTS, "settings-lab-link-switch.png") });
    await page.locator("form", { has: box }).getByRole("button", { name: "Save" }).click();
    await page.waitForURL(/\/settings\?success=/, { timeout: 60_000 });
    await expect(page.getByText("Gem Research Lab is now in the menu.")).toBeVisible();
    expect(await switchOf(fx.businessA.id)).toBe(true);
    expect(await switchOf(fx.businessB.id), "another business is untouched").toBe(false);

    await page.goto("/certification", { waitUntil: "networkidle" });
    const link = sidebarLink(page);
    await expect(link).toHaveCount(1);
    // A plain link: the configured address exactly, nothing about the user added to it.
    await expect(link).toHaveAttribute("href", new URL(LAB_URL).toString());
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAccessibleName("Gem Research Lab (opens in a new tab)");
    await expect(page.locator("aside, nav").getByRole("link", { name: "Certification", exact: true })).toBeVisible();

    const button = page.getByRole("link", { name: /Open lab system/ });
    await expect(button).toHaveAttribute("href", new URL(LAB_URL).toString());
    await expect(button).toHaveAttribute("rel", "noopener noreferrer");
    await expect(button).toHaveAccessibleName("Open lab system (opens in a new tab)");
    await page.screenshot({ path: path.join(SHOTS, "nav-lab-link-desktop.png") });

    // Phone: it's in the slide-out menu too.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(sidebarLink(page)).toBeVisible();
    await sidebarLink(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "nav-lab-link-phone.png") });
    await page.context().close();
  });

  test("shown to the roles that can see Certification, hidden from the ones that can't", async ({ browser }) => {
    await setSwitch(fx.businessA.id, true);
    for (const role of ["ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] as const) {
      const page = await signedIn(browser, DEMO_ACCOUNTS[role]);
      await expect(sidebarLink(page), `${role} sees the link`).toHaveCount(1);
      await page.context().close();
    }
    for (const role of ["CRAFTSMAN", "CREATIVE"] as const) {
      const page = await signedIn(browser, DEMO_ACCOUNTS[role]);
      await expect(sidebarLink(page), `${role} doesn't see the link`).toHaveCount(0);
      expect(await page.content(), `${role}: the address isn't anywhere in the page`).not.toContain(new URL(LAB_URL).host);
      await page.context().close();
    }
  });

  test("a second business with the switch off never sees it", async ({ browser }) => {
    await setSwitch(fx.businessA.id, true);
    const page = await signedIn(browser, TEST_ACCOUNTS.otherOwner);
    await page.goto("/certification", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Certification", exact: true })).toBeVisible();
    await expect(sidebarLink(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Open lab system/ })).toHaveCount(0);
    expect(await page.content()).not.toContain(new URL(LAB_URL).host);
    await page.context().close();
  });

  test("a saved sidebar order from before the link existed still works, and the link can be reordered", async ({ browser }) => {
    await setSwitch(fx.businessA.id, true);
    const db = testDb();
    const before = await db.navSettings.findUnique({ where: { id: fx.businessA.id } });
    try {
      // An order saved before this entry existed: it simply lands after the ones that are listed.
      await db.navSettings.upsert({
        where: { id: fx.businessA.id },
        create: { id: fx.businessA.id, businessId: fx.businessA.id, order: ["/inventory", "/dashboard"] },
        update: { order: ["/inventory", "/dashboard"] },
      });
      const page = await signedIn(browser, DEMO_ACCOUNTS.OWNER);
      await expect(sidebarLink(page)).toHaveCount(1);

      // Saving the order stores the entry under its fixed key — never under the lab's address.
      await page.getByRole("button", { name: "Edit sidebar order" }).click();
      await page.getByRole("button", { name: "Save order" }).click();
      await expect(page.getByRole("button", { name: "Edit sidebar order" })).toBeVisible({ timeout: 30_000 });
      const saved = (await db.navSettings.findUniqueOrThrow({ where: { id: fx.businessA.id } })).order;
      expect(saved).toContain("external:gem-research-lab");
      expect(saved.join(" ")).not.toContain(new URL(LAB_URL).host);

      // …and an order that puts it first is honoured.
      await db.navSettings.update({ where: { id: fx.businessA.id }, data: { order: ["external:gem-research-lab", "/dashboard"] } });
      await page.reload({ waitUntil: "networkidle" });
      await openMenuSection(page, "Certificates & labs");
      await expect(page.locator("#sidebar-certificates a").first()).toHaveAccessibleName("Gem Research Lab (opens in a new tab)");
      await page.context().close();
    } finally {
      if (before) await db.navSettings.update({ where: { id: fx.businessA.id }, data: { order: before.order } });
      else await db.navSettings.deleteMany({ where: { id: fx.businessA.id } });
    }
  });
});

test("the switch can only be changed by an Owner or Admin — checked by calling the action directly", async ({ browser }) => {
  await setSwitch(fx.businessA.id, false);

  // Learn the action's id from a real submission by the Owner…
  const owner = await signedIn(browser, DEMO_ACCOUNTS.OWNER);
  const calls = recordServerActions(owner);
  await owner.goto("/settings", { waitUntil: "networkidle" });
  const box = owner.getByLabel("Show Gem Research Lab system in the menu");
  await box.check();
  await owner.locator("form", { has: box }).getByRole("button", { name: "Save" }).click();
  await owner.waitForURL(/\/settings\?success=/, { timeout: 60_000 });
  expect(await switchOf(fx.businessA.id)).toBe(true);
  const action = calls.at(-1);
  expect(action, "the Owner's submission was recorded").toBeTruthy();
  await owner.context().close();

  // …then make the very same "switch it ON" call as people who must not be able to.
  for (const role of ["MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const) {
    await setSwitch(fx.businessA.id, false);
    const page = await signedIn(browser, DEMO_ACCOUNTS[role]);
    const result = await callAction(page, action!, action!.body);
    expect(result.status, `${role} is refused`).toBe(500);
    expect(await switchOf(fx.businessA.id), `${role} changed nothing`).toBe(false);
    await page.context().close();
  }

  // An Owner of ANOTHER business making the call only ever changes their own business.
  await setSwitch(fx.businessA.id, false);
  await setSwitch(fx.businessB.id, false);
  const other = await signedIn(browser, TEST_ACCOUNTS.otherOwner);
  await callAction(other, action!, action!.body);
  expect(await switchOf(fx.businessA.id), "business A is untouched by business B's Owner").toBe(false);
  expect(await switchOf(fx.businessB.id)).toBe(true);
  await other.context().close();

  // Positive control: the same direct call works for an Admin, so the refusals above are real.
  const admin = await signedIn(browser, DEMO_ACCOUNTS.ADMIN);
  const allowed = await callAction(admin, action!, action!.body);
  expect([200, 303]).toContain(allowed.status);
  expect(await switchOf(fx.businessA.id)).toBe(true);
  await admin.context().close();
});

test("with no address configured on the server there is no link, even with the switch on", async ({ browser }) => {
  test.skip(Boolean(LAB_URL), "runs only when the app was started WITHOUT GEMLAB_STAFF_APP_URL");
  await setSwitch(fx.businessA.id, true);
  const page = await signedIn(browser, DEMO_ACCOUNTS.OWNER);
  await page.goto("/certification", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Certification", exact: true })).toBeVisible();
  await expect(sidebarLink(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Open lab system/ })).toHaveCount(0);
  await page.goto("/settings", { waitUntil: "networkidle" });
  await expect(page.getByText("This server doesn't have the lab system's address yet")).toBeVisible();
  await page.context().close();
});
