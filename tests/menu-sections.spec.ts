import { expect, test, type Page } from "@playwright/test";
import { openMenuSection } from "./support/menu";
import { DEMO_ACCOUNTS, loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";

/** The full side menu: sections that open when tapped, one at a time. */
const SHOTS = process.env.SHOTS_DIR;
const menu = (page: Page) => page.locator("aside nav");
const headers = (page: Page) => menu(page).locator("button[aria-expanded]");
const header = (page: Page, name: string) => menu(page).getByRole("button", { name: new RegExp(`^${name}`) });
const link = (page: Page, name: string) => menu(page).getByRole("link", { name, exact: true });

test("sections open and close one at a time, and follow the page you are on", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(link(page, "Dashboard")).toBeVisible();
  await expect(menu(page).locator('button[aria-expanded="true"]')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-closed.png` });

  await header(page, "Stock").click();
  await expect(link(page, "Inventory")).toBeVisible();
  if (SHOTS) {
    await page.waitForTimeout(250); // the arrow turns
    await page.screenshot({ path: `${SHOTS}/menu-stock.png` });
  }
  // From the keyboard too, and opening one closes the other.
  await header(page, "Money & reports").focus();
  await page.keyboard.press("Enter");
  await expect(link(page, "Accounting")).toBeVisible();
  await expect(link(page, "Inventory")).toBeHidden();
  await expect(header(page, "Money & reports")).toBeInViewport();
  await header(page, "Money & reports").click();
  await expect(link(page, "Accounting")).toBeHidden();

  // On a computer the menu stays in place while the page scrolls.
  await page.mouse.move(800, 400);
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await expect(link(page, "Dashboard")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Edit sidebar order" })).toBeInViewport();

  // Going to a page opens its section, and only that one.
  await header(page, "Sales & customers").click();
  await link(page, "Customers").click();
  await page.waitForURL("**/customers");
  await expect(header(page, "Sales & customers")).toHaveAttribute("aria-expanded", "true");
  await page.goto("/inventory/where", { waitUntil: "networkidle" });
  await expect(menu(page).locator('button[aria-expanded="true"]')).toHaveCount(1);
  await expect(link(page, "Where is my stock")).toBeVisible();
  // Closed by hand, the heading still says where you are.
  await header(page, "Stock").click();
  await expect(header(page, "Stock")).toHaveAccessibleName(/the page you are on is in here/);
});

for (const role of ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const) {
  test(`${role}: every page in the menu can be reached, and no section is empty`, async ({ page }) => {
    await loginAs(page, role);
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const all = await menu(page).locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
    const seen = new Set<string>();
    const collect = async () => {
      for (const a of await menu(page).getByRole("link").all()) seen.add((await a.getAttribute("href"))!);
    };
    await collect();
    for (const button of await headers(page).all()) {
      const before = seen.size;
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await collect();
      expect(seen.size - before, `${await button.textContent()} holds at least two pages`).toBeGreaterThan(1);
    }
    // Once each: the marketplace is under its own name and under GemLog OS.
    expect([...seen].sort()).toEqual([...new Set(all)].sort());
    if (role !== "OWNER") expect(all).not.toContain("/settings");
  });
}

test("on a phone: tap a section, tap a page, and the menu gets out of the way", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await loginAs(page, "OWNER");
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open menu" }).tap();
  await expect(header(page, "Stock")).toBeInViewport();
  // The whole closed menu fits without scrolling.
  await expect(header(page, "Business setup")).toBeInViewport();
  await page.waitForTimeout(300); // the drawer slides in
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-phone-closed.png` });
  await header(page, "Stock").tap();
  await expect(link(page, "Booths")).toBeVisible();
  for (const box of await Promise.all([header(page, "Stock").boundingBox(), link(page, "Booths").boundingBox()])) {
    expect(box!.height).toBeGreaterThanOrEqual(40);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-phone-stock.png` });
  // Opening a lower one closes Stock above it; the one tapped stays in sight.
  await header(page, "Business setup").tap();
  await expect(header(page, "Business setup")).toBeInViewport();
  await header(page, "Stock").tap();
  await link(page, "Booths").tap();
  await page.waitForURL("**/inventory/booths");
  await expect(header(page, "Stock")).not.toBeInViewport();
  await context.close();
});

test("the order can be changed inside a group, and an earlier order still counts", async ({ page }) => {
  await loginAs(page, "OWNER");
  const db = testDb();
  const { businessId } = await db.staff.findFirstOrThrow({ where: { email: DEMO_ACCOUNTS.OWNER.email }, select: { businessId: true } });
  const before = await db.navSettings.findUnique({ where: { id: businessId } });
  try {
    await db.navSettings.upsert({
      where: { id: businessId },
      create: { id: businessId, businessId, order: ["/reports", "/customers", "/accounting", "/sales"] },
      update: { order: ["/reports", "/customers", "/accounting", "/sales"] },
    });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await openMenuSection(page, "Money & reports");
    await expect(page.locator("#sidebar-money a")).toHaveText(["Reports", "Accounting"]);

    await page.getByRole("button", { name: "Edit sidebar order" }).click();
    const rows = page.locator("aside li[draggable]");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-edit.png` });
    await rows.filter({ hasText: /^Accounting$/ }).dragTo(rows.filter({ hasText: /^Reports$/ }));
    // Into another group: nothing happens.
    await rows.filter({ hasText: /^Customers$/ }).dragTo(rows.filter({ hasText: /^Reports$/ }));
    await page.getByRole("button", { name: "Save order" }).click();
    await expect(page.getByRole("button", { name: "Edit sidebar order" })).toBeVisible();
    await page.reload({ waitUntil: "networkidle" });
    await openMenuSection(page, "Money & reports");
    await expect(page.locator("#sidebar-money a")).toHaveText(["Accounting", "Reports"]);
    await expect(page.locator("#sidebar-sales a").first()).toHaveText("Customers");
  } finally {
    if (before) await db.navSettings.update({ where: { id: businessId }, data: { order: before.order } });
    else await db.navSettings.deleteMany({ where: { id: businessId } });
  }
});
