import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { throwaway } from "./support/throwaway";

/**
 * GemLog Marketplace at an address of its own (MARKET_HOST), apart from GemLog
 * OS (GEMFLOW_HOME_HOST). Start the app and this suite with
 * GEMFLOW_HOME_HOST=gemlog.localhost MARKET_HOST=mpgem.localhost.
 */
test.skip(process.env.MARKET_HOST !== "mpgem.localhost", "start the app and this suite with MARKET_HOST=mpgem.localhost");

const prisma = new PrismaClient();
const t = throwaway("addr", prisma);
type Shop = Awaited<ReturnType<typeof t.makeBusiness>>;
let whole: Shop;

test.beforeAll(async () => {
  await t.removeAll();
  whole = await t.makeBusiness("whole", ["OWNER", "SALES"], { name: `Whole ${t.run}` });
  await t.makeBusiness("free", ["OWNER"], { name: `Free ${t.run}`, tools: ["shop"] });
  await prisma.inventoryItem.create({ data: { businessId: whole.id, branchId: whole.branchId, sku: "AD-1", name: `Address sapphire ${t.run}`, category: "LOOSE_STONE", gemstoneType: "Blue Sapphire", costPrice: 1, sellingPrice: 100, visibility: "PUBLIC" } });
});
test.afterAll(async () => {
  await t.removeAll();
  await prisma.$disconnect();
});

const at = (host: string, baseURL: string | undefined, path: string) => `http://${host}.localhost:${new URL(baseURL!).port}${path}`;

test("each address has its own front page, and they lead to each other", async ({ page, baseURL }) => {
  await page.goto(at("mpgem", baseURL, "/"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gemstones for sale");
  await expect(page).toHaveTitle("GemLog Marketplace");
  // Only what is for sale: the explaining and the prices of the system are at GemLog OS.
  await expect(page.locator("main article").first()).toBeVisible();
  for (const words of ["How buying works", "Keep your stones in one place"]) await expect(page.getByText(words)).toHaveCount(0);
  await page.goto(at("gemlog", baseURL, "/"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One stone, its whole life on one page.");
  await expect(page).toHaveTitle("GemLog OS");
  await expect(page.getByRole("banner").getByRole("link", { name: "GemLog Marketplace" })).toHaveAttribute("href", "https://mpgem.localhost/");
  for (const words of ["How buying works", "Keep your stones in one place"]) await expect(page.getByRole("heading", { name: words })).toBeVisible();
});

test("old marketplace links at the GemLog OS address are sent on, with what was searched", async ({ page, baseURL }) => {
  for (const path of ["/open-shop", "/my-orders/sign-in", "/favourites", "/?q=ruby", "/?category=rings"]) {
    await page.goto(at("gemlog", baseURL, path));
    expect(page.url()).toBe(at("mpgem", baseURL, path));
  }
  await page.goto(at("gemlog", baseURL, "/login"));
  expect(new URL(page.url()).hostname).toBe("gemlog.localhost");
});

test("a visitor can't claim to be at the other address", async ({ page, baseURL }) => {
  await page.setExtraHTTPHeaders({ "x-gemflow-home": "1", "x-gemflow-os": "1", "x-gemflow-apart": "1", "x-app-host": "guess mpgem.localhost" });
  await page.goto(at("nowhere", baseURL, "/"));
  await expect(page).toHaveURL(/\/login/);
});

test("the system's pages asked for at the marketplace are opened at GemLog OS", async ({ page, baseURL }) => {
  for (const path of ["/about", "/pricing"]) {
    await page.goto(at("mpgem", baseURL, path));
    expect(page.url()).toBe(at("gemlog", baseURL, path));
  }
  await page.goto(at("mpgem", baseURL, "/sales"));
  expect(page.url(), "the system asks who it is").toBe(at("gemlog", baseURL, "/login"));
});

test("GemLog OS's sign-in has three doors, and a business's own address has none", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at("gemlog", baseURL, "/login"), { waitUntil: "networkidle" });
  const doors = page.getByRole("navigation", { name: "Where do you want to sign in?" });
  await expect(doors.getByRole("link")).toHaveCount(3);
  await expect(doors.getByRole("link", { name: /^Marketplace/ })).toHaveAttribute("href", "https://mpgem.localhost/my-orders/sign-in");
  await expect(doors.getByRole("link", { name: /^Trader and business/ })).toHaveAttribute("aria-current", "page");
  // The labs' system has no address here: the door says so instead of leading nowhere.
  await expect(doors.getByRole("link", { name: /^Gem lab/ })).toHaveAttribute("href", "/help?product=gemlab-os");
  await expect(page.getByRole("main").getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/doors-phone.png`, fullPage: true });
  await page.goto(at("nowhere", baseURL, "/login"));
  await expect(page.getByRole("navigation", { name: "Where do you want to sign in?" })).toHaveCount(0);
});

test("one sign-in page, for buying or for selling", async ({ page, baseURL }) => {
  await page.goto(at("mpgem", baseURL, "/"), { waitUntil: "networkidle" });
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "I'm buying" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "I'm selling" }).click();
  await page.waitForURL("**/login");
  await expect(page.getByRole("link", { name: "I'm selling" })).toHaveAttribute("aria-current", "page");
});

for (const [who, home, tabs, os] of [
  ["free", "/my-shop", ["My pieces", "Add a piece", "Orders", "Certificates", "News", "Settings"], 0],
  ["whole", "/inventory/marketplace", ["My pieces", "Orders", "Certificates", "Shopify", "News"], 1],
] as const) {
  test(`a seller stays in the marketplace after signing in (${who} shop)`, async ({ page, baseURL }) => {
    await page.goto(at("mpgem", baseURL, "/login"), { waitUntil: "networkidle" });
    await page.getByLabel("Email").fill(t.email(who, "OWNER"));
    await page.getByLabel("Password").fill(t.password);
    await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(at("mpgem", baseURL, home));
    await expect(page.getByRole("searchbox", { name: "Search gems and jewellery" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "My shop" }).getByRole("link")).toHaveText([...tabs]);
    await expect(page.getByRole("link", { name: "Open GemLog OS" })).toHaveCount(os);
    // The front page is the same one everybody sees, with the way back.
    await page.goto(at("mpgem", baseURL, "/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gemstones for sale");
    await expect(page.getByRole("banner").getByRole("link", { name: "My shop", exact: true })).toBeVisible();
  });
}

test("a role that may not sell gets no seller's menu, and the pages stay shut", async ({ page, baseURL }) => {
  await page.goto(at("mpgem", baseURL, "/login"), { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(t.email("whole", "SALES"));
  await page.getByLabel("Password").fill(t.password);
  await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/inventory/marketplace");
  await expect(page.getByText("You don't have access to this page.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "My shop" })).toHaveCount(0);
  await page.goto(at("mpgem", baseURL, "/market-orders"));
  await expect(page.getByRole("heading", { name: "Marketplace orders" })).toHaveCount(0);
});
