import { expect, test } from "@playwright/test";
import bcrypt from "bcryptjs";
import { DEMO_ACCOUNTS, loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";
import { openMenuSection } from "./support/menu";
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
test.use({ deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 }); // sharp when a person will look at them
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
  await expect(other.locator("aside")).not.toContainText("SaaS Business");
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

test("the owner's menu has SaaS Business: every system with its places to go; staff don't", async ({ browser }) => {
  test.skip(!configured, "needs PLATFORM_SUPERADMIN_EMAILS");
  const owner = await (await browser.newContext()).newPage();
  await loginAs(owner, "OWNER");
  await openMenuSection(owner, "SaaS Business");
  const section = owner.locator("#sidebar-saas");
  await expect(section.getByRole("link", { name: "Platform Admin" })).toBeVisible();
  await expect(section.getByRole("link", { name: "Customer support" })).toBeVisible();
  await expect(section.getByRole("link", { name: "Clients", exact: true })).toBeVisible();
  // Only systems whose address the server knows.
  const { GEMLOG_OS_URL: gemLog, GEMLAB_PUBLIC_URL: labFront, GEMLAB_STAFF_APP_URL: labStaff, CONTENT_ENGINE_URL: content, TRADING_LAB_URL: trading, TEA_SHOP_URL: teaShop, TEA_ERP_URL: teaErp, DINEFLOW_URL: dineFlow, SLAPS_URL: slaps, REALTY_SITE_URL: realtySite, PRIME_OS_URL: primeOs, REALTY_PLATFORM_URL: realtyPlatform } = process.env;
  for (const [name, address, path] of [
    ["GemLog Marketplace: Open", gemLog, "/"],
    ["GemLog OS: Front page", gemLog, "/about"],
    ["GemLog OS: Sign in", gemLog, "/login"],
    ["GemLab OS: Front page", labFront, "/"],
    ["GemLab OS: Sign in", labStaff, "/login"],
    ["YouTube Automation (Content Engine): Open", content, "/"],
    ["YouTube Automation (Content Engine): Sign in", content, "/admin/login"],
    ["Ceylon Tea: Front page", teaShop, "/"],
    ["Ceylon Tea: Sign in", teaErp, "/login"],
    ["Ceylon Tea: Manage factories", teaErp, "/platform"],
    ["Prime OS (RealtyOS): Front page", realtySite, "/"],
    ["Prime OS (RealtyOS): Sign in", primeOs, "/prime-os/login"],
    ["Prime OS (RealtyOS): Manage clients", realtyPlatform, "/prime-os/platform"],
    ["DineFlow: Front page", dineFlow, "/restaurants"],
    ["DineFlow: Sign in", dineFlow, "/"],
    ["SLAPS: Sign in", slaps, "/login"],
    ["SLAPS: Member sign in", slaps, "/member-login"],
    ["SLAPS: Manage associations", slaps, "/platform"],
    ["Aura Trading Lab: Open", trading, "/"],
    ["Aura Lab AI Agency: Front page", "https://aura.baza-boutique.com", "/"],
    ["Aura Lab AI Agency: Sign in", "https://auralab.baza-boutique.com", "/login"],
    ["Growth Centre (Marketing): Open", "https://growth.baza-boutique.com", "/"],
  ] as const) {
    const link = section.getByRole("link", { name: `${name} (opens in a new tab)`, exact: true });
    await expect(link, name).toHaveCount(address ? 1 : 0);
    if (!address) continue;
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", new URL(path, address).toString());
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  // Built but not hosted: its saved screens instead, which open without signing in.
  for (const [name, address, heading] of [
    ["GemLab OS: Front page (preview)", labFront || labStaff, "Test the stone."],
    ["GemLab OS: Sign in (preview)", labFront || labStaff, "Welcome back"],
    ["DineFlow: Preview", dineFlow, "DineFlow"],
    ["SLAPS: Preview", slaps, "SLAPS"],
  ] as const) {
    const link = section.getByRole("link", { name: `${name} (opens in a new tab)`, exact: true });
    await expect(link, name).toHaveCount(address ? 0 : 1);
    if (address) continue;
    const [tab] = await Promise.all([owner.waitForEvent("popup"), link.click()]);
    await expect(tab.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await tab.close();
  }
  if (process.env.SHOTS_DIR) await owner.screenshot({ path: `${process.env.SHOTS_DIR}/menu-saas.png` });

  const admin = await (await browser.newContext()).newPage();
  await loginAs(admin, "ADMIN");
  await expect(admin.locator("aside")).not.toContainText("SaaS Business");
});

test("a business opens with one tool, gets another later, and never with nothing ticked", async ({ page }) => {
  test.skip(!configured, "the demo Owner isn't a platform admin here");
  await loginAs(page, "OWNER");
  await page.goto("/platform-admin");
  const name = `platform-admin-test tools ${tw.run}`;
  const form = page.locator("form", { has: page.getByLabel("What they are") });
  const fill = async () => {
    await form.locator('[name="businessName"]').fill(name);
    await form.locator('[name="ownerEmail"]').fill(`tools.${tw.run}@example.com`);
    await form.locator('[name="ownerPassword"]').fill(`Tools-${tw.run}-Example9`);
    await form.locator('[name="currency"]').selectOption({ index: 1 });
    await form.getByLabel("Only these tools").check();
  };
  await fill();
  await tw.shot(page, "admin-choose-tools", 1280, 900);
  await tw.shot(page, "admin-choose-tools-phone", 390, 844);
  await form.getByRole("button", { name: "Create business" }).click();
  await expect(page.getByText("Tick at least one tool")).toBeVisible();
  expect(await db.business.count({ where: { name } })).toBe(0);

  await fill();
  await form.getByLabel("People Desk").check();
  await form.getByLabel("Plan", { exact: true }).selectOption("STARTER");
  await form.getByRole("button", { name: "Create business" }).click();
  await expect.poll(() => db.business.count({ where: { name } })).toBe(1);
  const made = await db.business.findFirstOrThrow({ where: { name }, include: { platformClient: true } });
  expect([made.tools, made.plan]).toEqual([["people"], "STARTER"]);
  await page.goto(`/platform-admin/clients/${made.platformClient!.id}`);
  await expect(page.getByText("Only People Desk.")).toBeVisible();

  await page.goto("/platform-admin");
  const row = page.locator("form", { has: page.locator(`input[name="name"][value="${name}"]`) });
  await expect(row.getByLabel("People Desk")).toBeChecked();
  await row.getByLabel("Stock Room").check();
  await row.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await db.business.findUniqueOrThrow({ where: { id: made.id } })).tools).toEqual(["people", "stock"]);
  await page.goto("/platform-admin");
  await row.getByLabel("The whole system").check();
  await row.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await db.business.findUniqueOrThrow({ where: { id: made.id } })).tools).toEqual([]);

  // The platform owner's own business has no switch to lock itself out with.
  const own = await db.business.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  await expect(page.locator("form", { has: page.locator(`input[name="name"][value="${own.name}"]`) }).getByLabel("Only these tools")).toHaveCount(0);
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

test("the platform owner hears of a free subscription, and of wrong passwords on their account", async ({ page, browser }) => {
  test.skip(!configured, "needs PLATFORM_SUPERADMIN_EMAILS");
  const since = new Date();
  const told = (title: string) => db.notification.count({ where: { title, createdAt: { gte: since } } });
  await loginAs(page, "OWNER");
  await page.goto("/platform-admin", { waitUntil: "networkidle" });
  const row = page.locator("form").filter({ has: page.locator('input[name="name"][value="Another Shop"]') });
  await row.locator('input[name="grantedFree"]').uncheck();
  await row.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => told("A free subscription was ended")).toBe(1);

  const first = await db.business.findFirstOrThrow({ orderBy: { createdAt: "asc" }, select: { id: true } });
  const mine = { businessId_email: { businessId: first.id, email: DEMO_ACCOUNTS.OWNER.email } };
  try {
    await db.staff.update({ where: mine, data: { failedLoginAttempts: 4 } });
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto("/login", { waitUntil: "networkidle" });
    await stranger.fill('input[name="email"]', DEMO_ACCOUNTS.OWNER.email);
    await stranger.fill('input[name="password"]', "not-the-password");
    await stranger.click('button[type="submit"]');
    await expect(stranger.getByText("Incorrect password.")).toBeVisible();
    await expect.poll(() => told("Wrong passwords on your account")).toBe(1);
  } finally {
    await db.staff.update({ where: mine, data: { failedLoginAttempts: 0, lockedUntil: null } });
  }
});
