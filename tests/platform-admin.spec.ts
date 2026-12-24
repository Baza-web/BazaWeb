import { expect, test } from "@playwright/test";
import bcrypt from "bcryptjs";
import { DEMO_ACCOUNTS, loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Who counts as the platform admin. Needs the app started with
 * PLATFORM_SUPERADMIN_EMAILS set to the demo Owner's address.
 */
const db = testDb();
const tw = throwaway("platform-admin-test", db);
const REFUSED = "You don't have access to this page.";
const OTHER_PASSWORD = `Pa!${Date.now()}-other`;

test.describe.configure({ mode: "serial" });
let configured = false;

test.beforeAll(async () => {
  await tw.removeAll();
  const shop = await tw.makeBusiness("a", ["OWNER"], { name: "Another Shop" });
  // What any other business's Owner can do: a staff account with the platform admin's address and a password of their own.
  await db.staff.create({
    data: { name: "Not the admin", email: DEMO_ACCOUNTS.OWNER.email, passwordHash: await bcrypt.hash(OTHER_PASSWORD, 10), role: "OWNER", branchId: shop.branchId, businessId: shop.id },
  });
});
test.afterAll(() => tw.removeAll());

test("the platform admin's address in another business opens nothing; the real account does", async ({ page, browser }) => {
  await loginAs(page, "OWNER");
  await page.goto("/platform-admin");
  test.skip(await page.getByText(REFUSED).isVisible(), "the demo Owner isn't a platform admin here (PLATFORM_SUPERADMIN_EMAILS)");
  configured = true;
  await expect(page.getByLabel("What they are")).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto("/login", { waitUntil: "networkidle" });
  await other.fill('input[name="email"]', DEMO_ACCOUNTS.OWNER.email);
  await other.fill('input[name="password"]', OTHER_PASSWORD);
  await other.click('button[type="submit"]');
  await other.waitForURL((u) => !u.pathname.includes("/login"));
  await expect(other.getByRole("link", { name: "Platform Admin", includeHidden: true })).toHaveCount(0);
  await other.goto("/platform-admin");
  await expect(other.getByText(REFUSED)).toBeVisible();

  // The admin's open page, sent with the other person's sign-in: refused on the action itself.
  const cookies = await other.context().cookies();
  await page.context().clearCookies();
  await page.context().addCookies(cookies);
  const before = await db.business.count();
  const form = page.locator("form", { has: page.getByLabel("What they are") });
  await form.locator('[name="businessName"]').fill("Should Not Exist");
  await form.locator('[name="ownerEmail"]').fill("should.not.exist@example.com");
  await form.locator('[name="ownerPassword"]').fill(`Nope-${Date.now()}-x`);
  await form.getByRole("button", { name: "Create business" }).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  expect(await db.business.count()).toBe(before);
});

test("someone with the same password in both businesses is still the admin from either", async ({ browser }) => {
  test.skip(!configured, "needs PLATFORM_SUPERADMIN_EMAILS");
  await db.staff.updateMany({
    where: { email: DEMO_ACCOUNTS.OWNER.email, business: { slug: { startsWith: "platform-admin-test-" } } },
    data: { passwordHash: await bcrypt.hash(DEMO_ACCOUNTS.OWNER.password, 10) },
  });
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', DEMO_ACCOUNTS.OWNER.email);
  await page.fill('input[name="password"]', DEMO_ACCOUNTS.OWNER.password);
  await page.click('button[type="submit"]');
  const choice = page.getByRole("button", { name: /Another Shop/ });
  await choice.click();
  await page.waitForURL(/dashboard/);
  await page.goto("/platform-admin");
  await expect(page.getByLabel("What they are")).toBeVisible();
});
