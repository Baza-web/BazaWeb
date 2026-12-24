import crypto from "node:crypto";
import { test, expect, type Browser } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DENIED_TEXT, loginAs } from "./support/accounts";

/**
 * "I have 15 stones and want the public to see only 5." Three throwaway
 * businesses are made in the database: a trader with 15 stones, an approved
 * dealer and a business nobody has approved. Everything else goes through
 * the real pages.
 *
 * The public shop and marketplace pages choose a business from the web
 * address, so the server under test needs TENANT_SUBDOMAIN_SUFFIX=.localhost
 * and GEMFLOW_HOME_HOST=gemlog.localhost (browsers send *.localhost here).
 */
const prisma = new PrismaClient();
const run = crypto.randomBytes(3).toString("hex");
const password = `Tm!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const SECRET_NOTE = `internal-note-${run}`;
const COST = 41234567;
const RETAIL = 52345678;
const TRADE_PRICE = 47654321;
const ids: Record<string, string> = {};
const stone: string[] = [];
const names = Array.from({ length: 15 }, (_, i) => `Market Stone ${run}-${String(i + 1).padStart(2, "0")}`);
const digits = (n: number) => new Intl.NumberFormat("en-US").format(n);

async function makeBusiness(key: "trader" | "dealer" | "outsider", approved: boolean) {
  const business = await prisma.business.create({
    data: { name: `Market ${key} ${run}`, slug: `mkt-${key}-${run}`, plan: "PRO", grantedFree: true, subdomainEnabled: true, storefrontEnabled: key === "trader", whatsappContactNumber: "66800000000", tradeApprovedAt: approved ? new Date() : null },
  });
  ids[key] = business.id;
  const branch = await prisma.branch.create({ data: { name: "Main", businessId: business.id } });
  ids[`${key}Branch`] = branch.id;
  const passwordHash = await bcrypt.hash(password, 10);
  for (const role of ["OWNER", "SALES"] as const) {
    await prisma.staff.create({ data: { name: `${key} ${role}`, email: `${role}.${key}.${run}@example.com`.toLowerCase(), passwordHash, role, branchId: branch.id, businessId: business.id } });
  }
}

async function signIn(browser: Browser, key: string, role = "owner") {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', `${role}.${key}.${run}@example.com`);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  return page;
}

function publicUrl(baseURL: string | undefined, host: string, path: string) {
  return `http://${host}.localhost:${new URL(baseURL!).port}${path}`;
}

test.describe.configure({ mode: "serial" });

/** By slug, not by this run's ids, so a run that was cut short is cleaned up by the next one. */
async function removeTestBusinesses() {
  const made = await prisma.business.findMany({ where: { slug: { startsWith: "mkt-" }, name: { startsWith: "Market " } }, select: { id: true } });
  const where = { businessId: { in: made.map((b) => b.id) } };
  await prisma.editRequest.deleteMany({ where });
  await prisma.qRScan.deleteMany({ where });
  await prisma.qRCode.deleteMany({ where });
  await prisma.labelTemplate.deleteMany({ where });
  await prisma.inventoryItem.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.staffActivityLog.deleteMany({ where });
  await prisma.staff.deleteMany({ where });
  await prisma.inventoryAttributeOption.deleteMany({ where });
  await prisma.branch.deleteMany({ where });
  await prisma.business.deleteMany({ where: { id: { in: made.map((b) => b.id) } } });
}

test.beforeAll(async () => {
  await removeTestBusinesses();
  await makeBusiness("trader", true);
  await makeBusiness("dealer", true);
  await makeBusiness("outsider", false);
  for (const [i, name] of names.entries()) {
    const item = await prisma.inventoryItem.create({
      data: { businessId: ids.trader, branchId: ids.traderBranch, sku: `MKT-${run}-${i + 1}`, name, category: "LOOSE_STONE", gemstoneType: "Sapphire", caratWeight: 1 + i / 10, costPrice: COST, sellingPrice: RETAIL, notes: SECRET_NOTE },
    });
    stone.push(item.id);
  }
});

test.afterAll(async () => {
  await removeTestBusinesses();
  await prisma.$disconnect();
});

test("15 stones start private; the owner ticks 5 and only those 5 become public", async ({ browser }) => {
  const page = await signIn(browser, "trader");
  await page.goto("/inventory/marketplace");
  await expect(page.getByText("0 of 15", { exact: false })).toBeVisible();
  expect(await page.locator('input[name="itemId"]:checked').count(), "nothing may start ticked").toBe(0);

  await page.getByRole("button", { name: "Public", exact: true }).click();
  await expect(page.getByText("Tick at least one stone or item first.")).toBeVisible();

  for (const id of stone.slice(0, 5)) await page.locator(`input[value="${id}"]`).check();
  await page.getByRole("button", { name: "Public", exact: true }).click();
  await expect(page.getByText("5 items set to Public.")).toBeVisible();
  await expect(page.getByText("5 of 15", { exact: false })).toBeVisible();

  await page.locator(`input[value="${stone[5]}"]`).check();
  await page.locator(`input[value="${stone[6]}"]`).check();
  await page.getByRole("button", { name: "Trade", exact: true }).click();
  await expect(page.getByText("2 items set to Trade.")).toBeVisible();
  expect(await prisma.inventoryItem.groupBy({ by: ["visibility"], where: { businessId: ids.trader }, _count: true, orderBy: { visibility: "asc" } })).toEqual([
    { visibility: "SHOP", _count: 8 }, { visibility: "TRADE", _count: 2 }, { visibility: "PUBLIC", _count: 5 },
  ]);
  await page.context().close();
});

test("the public shop and the marketplace show those 5 and nothing private", async ({ browser, baseURL }) => {
  await prisma.inventoryItem.update({ where: { id: stone[0] }, data: { publicShowPrice: false } });
  // Once as a stranger, once carrying another business's staff cookie: the answer must be the same.
  const stranger = await (await browser.newContext()).newPage();
  const staffElsewhere = await signIn(browser, "outsider");
  const cookies = await staffElsewhere.context().cookies();
  const carrying = await (await browser.newContext()).newPage();
  await carrying.context().addCookies(cookies.map((c) => ({ ...c, domain: `mkt-trader-${run}.localhost` })));

  for (const page of [stranger, carrying]) {
    await page.goto(publicUrl(baseURL, `mkt-trader-${run}`, "/shop"));
    for (const [i, name] of names.entries()) await expect(page.getByText(name, { exact: true })).toHaveCount(i < 5 ? 1 : 0);
    await expect(page.getByText("Price on request")).toHaveCount(1);
    const html = await page.content();
    expect(html).not.toContain(SECRET_NOTE);
    expect(html).not.toContain(String(COST));
    for (const [i, expected] of [[1, 200], [5, 404], [10, 404]]) {
      const response = await page.goto(publicUrl(baseURL, `mkt-trader-${run}`, `/shop/MKT-${run}-${i + 1}`));
      expect(response!.status(), names[i]).toBe(expected);
    }
    // A hidden price must not be sitting in the page source either.
    await page.goto(publicUrl(baseURL, `mkt-trader-${run}`, `/shop/MKT-${run}-1`));
    await expect(page.getByText("Price on request")).toBeVisible();
    const detail = await page.content();
    expect(detail).not.toContain(String(RETAIL));
    expect(detail).not.toContain(digits(RETAIL));
  }

  await stranger.goto(publicUrl(baseURL, "gemlog", "/?all=1"));
  for (const [i, name] of names.entries()) await expect(stranger.getByText(name, { exact: true })).toHaveCount(i < 5 ? 1 : 0);
  for (const page of [stranger, staffElsewhere, carrying]) await page.context().close();
});

test("an approved dealer sees trade and public stones, never a private one or a retail price that isn't public", async ({ browser }) => {
  await prisma.inventoryItem.update({ where: { id: stone[5] }, data: { tradePrice: TRADE_PRICE } });
  const page = await signIn(browser, "dealer");
  await page.goto(`/trade?q=${run}`);
  for (const [i, name] of names.entries()) await expect(page.getByText(name, { exact: true })).toHaveCount(i < 7 ? 1 : 0);

  await page.goto(`/trade/${stone[5]}`);
  await expect(page.getByText(digits(TRADE_PRICE), { exact: false })).toBeVisible();
  let html = await page.content();
  for (const secret of [SECRET_NOTE, String(COST), String(RETAIL), digits(RETAIL)]) expect(html).not.toContain(secret);

  await page.goto(`/trade/${stone[6]}`);
  await expect(page.getByText("Price on request")).toBeVisible();
  html = await page.content();
  expect(html).not.toContain(String(RETAIL));
  expect(html).not.toContain(digits(RETAIL));

  await page.goto(`/trade/${stone[10]}`);
  await expect(page.getByText(names[10])).toHaveCount(0);

  // Withdrawing the seller's approval takes its stones out at once.
  await prisma.business.update({ where: { id: ids.trader }, data: { tradeApprovedAt: null } });
  await page.goto(`/trade?q=${run}`);
  await expect(page.getByText("No stones match that search.")).toBeVisible();
  await prisma.business.update({ where: { id: ids.trader }, data: { tradeApprovedAt: new Date() } });
  await page.context().close();
});

test("an unapproved business and a role without access get no stones", async ({ browser, page }) => {
  const outsider = await signIn(browser, "outsider");
  await outsider.goto("/trade");
  await expect(outsider.getByText("Your business isn't approved yet", { exact: false })).toBeVisible();
  await expect(outsider.getByRole("link", { name: "Trade room" })).toHaveCount(0);
  await outsider.goto(`/trade/${stone[5]}`);
  await expect(outsider.getByText(DENIED_TEXT)).toBeVisible();
  await outsider.context().close();

  await loginAs(page, "CRAFTSMAN");
  await page.goto(`/trade/${stone[5]}`);
  await expect(page.getByText(DENIED_TEXT)).toBeVisible();
});

test("another business's owner can't change the trader's stones, even by sending their ids", async ({ browser }) => {
  const own = await prisma.inventoryItem.create({
    data: { businessId: ids.dealer, branchId: ids.dealerBranch, sku: `MKT-${run}-OWN`, name: `Dealer own ${run}`, category: "LOOSE_STONE", costPrice: 1, sellingPrice: 2 },
  });
  const page = await signIn(browser, "dealer");
  await page.goto("/inventory/marketplace");
  await page.locator(`input[value="${own.id}"]`).check();
  // Swap the id inside the request itself: what an attacker would send, whatever the page allows.
  let swapped = false;
  await page.route("**/inventory/marketplace**", async (route) => {
    const body = route.request().postData();
    if (route.request().method() !== "POST" || !body?.includes(own.id)) return route.continue();
    swapped = true;
    await route.continue({ postData: body.replaceAll(own.id, stone[14]) });
  });
  await page.getByRole("button", { name: "Public", exact: true }).click();
  await expect(page.getByText("Nothing to change", { exact: false })).toBeVisible();
  expect(swapped, "the request must really have carried the trader's id").toBe(true);
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: stone[14] } })).visibility).toBe("SHOP");
  await page.context().close();
});

test("a salesperson's old edit request can't make public again what the owner has since made private", async ({ browser }) => {
  const sales = await signIn(browser, "trader", "sales");
  await sales.goto("/inventory/marketplace");
  await expect(sales.getByText(DENIED_TEXT)).toBeVisible();
  await sales.goto(`/inventory/${stone[1]}`);
  await sales.locator('input[name="name"]').first().fill(`${names[1]} renamed`);
  await sales.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => prisma.editRequest.count({ where: { entityId: stone[1], status: "PENDING" } })).toBe(1);
  await sales.context().close();

  const owner = await signIn(browser, "trader");
  await owner.goto("/inventory/marketplace");
  await owner.locator(`input[value="${stone[1]}"]`).check();
  await owner.getByRole("button", { name: "Only my shop", exact: true }).click();
  await expect(owner.getByText("1 item set to Only my shop.")).toBeVisible();
  await owner.goto("/edit-requests");
  await owner.getByRole("button", { name: /approve/i }).first().click();
  await expect.poll(async () => (await prisma.inventoryItem.findUniqueOrThrow({ where: { id: stone[1] } })).name).toContain("renamed");
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: stone[1] } })).visibility).toBe("SHOP");
  await owner.context().close();
});
