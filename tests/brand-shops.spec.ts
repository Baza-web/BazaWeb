import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { throwaway } from "./support/throwaway";

/**
 * A business's brands as shops of their own on the marketplace. Needs the same
 * settings as tests/marketplace.spec.ts (GEMFLOW_HOME_HOST=gemlog.localhost).
 */
const prisma = new PrismaClient();
const { run, makeBusiness, removeAll } = throwaway("brsh", prisma);
const market = (baseURL: string | undefined, path: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${path}`;
let mine: Awaited<ReturnType<typeof makeBusiness>>;
const brand: Record<string, string> = {};
const item: Record<string, string> = {};
const slug = (name: string) => `brsh-${name}-${run}`;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  mine = await makeBusiness("house", ["OWNER"], { name: `House ${run}` });
  for (const [key, on] of [["gem", true], ["silver", true], ["closed", false]] as const) {
    brand[key] = (await prisma.brand.create({ data: { businessId: mine.id, name: `Brand ${key} ${run}`, marketOn: on, marketSlug: slug(key), marketAbout: key === "gem" ? "Stones from Ratnapura." : null } })).id;
  }
  for (const key of ["gem", "silver", "closed", "plain"]) {
    item[key] = (await prisma.inventoryItem.create({ data: { businessId: mine.id, branchId: mine.branchId, brandId: brand[key], sku: `BR-${key}`, name: `Piece ${key} ${run}`, category: "LOOSE_STONE", costPrice: 1, sellingPrice: 100, visibility: "PUBLIC" } })).id;
  }
});
test.afterAll(async () => {
  await removeAll();
  await prisma.$disconnect();
});

test("each brand's shop has only its own pieces, and says whose it is", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/shops/${slug("gem")}`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Brand gem ${run}`);
  await expect(page.getByText(`A House ${run} brand`)).toBeVisible();
  await expect(page.getByText("Stones from Ratnapura.")).toBeVisible();
  await expect(page.getByText(`Piece gem ${run}`)).toHaveCount(1);
  for (const other of ["silver", "closed", "plain"]) await expect(page.getByText(`Piece ${other} ${run}`)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Shops of the same business" }).getByRole("link", { name: `House ${run}` }).click();
  // The business's own shop: pieces without a brand, and those of a brand whose shop is off.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`House ${run}`);
  for (const [key, n] of [["plain", 1], ["closed", 1], ["gem", 0], ["silver", 0]] as const) await expect(page.getByText(`Piece ${key} ${run}`)).toHaveCount(n);
});

test("a shop that is off has no page, and nobody finds it by its name", async ({ page, baseURL }) => {
  expect((await page.goto(market(baseURL, `/shops/${slug("closed")}`)))?.status()).toBe(404);
  await page.goto(market(baseURL, `/?q=${encodeURIComponent(`Brand closed ${run}`)}`));
  await expect(page.getByText(`Piece closed ${run}`)).toHaveCount(0);
  await page.goto(market(baseURL, `/?q=${encodeURIComponent(`Brand silver ${run}`)}`));
  await expect(page.getByText(`Piece silver ${run}`)).toHaveCount(1);
});

test("a piece names its brand's shop, and the others count as other shops", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/listing/${item.gem}`));
  const seller = page.locator("#seller");
  await expect(seller).toContainText(`Brand gem ${run}`);
  await expect(seller).toContainText(`A House ${run} brand`);
  await expect(seller.getByRole("link", { name: "View shop" })).toHaveAttribute("href", `/shops/${slug("gem")}`);
  await expect(page.getByRole("heading", { name: "From other shops" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `More from Brand gem ${run}` })).toHaveCount(0);
});

test("an order remembers the brand's shop, and goes to the business", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/buy/${item.silver}`));
  const email = `buyer.${run}@example.com`;
  for (const [label, value] of [["Your name", "Test Buyer"], ["WhatsApp number", "+66812345678"], ["Country", "Thailand"], ["Address", "12 Test Road, Bangkok 10500"]] as const) await page.getByLabel(label).first().fill(value);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(`Br!${run}-long-enough-9`);
  await page.getByRole("button", { name: /Place order/ }).click();
  await page.waitForURL(/\/my-orders\/[a-z0-9]+/);
  await expect(page.getByText(`Sold by Brand silver ${run}`)).toBeVisible();
  const order = await prisma.marketOrder.findFirstOrThrow({ where: { itemId: item.silver } });
  expect([order.businessId, order.brandId]).toEqual([mine.id, brand.silver]);
  await prisma.marketOrder.deleteMany({ where: { businessId: mine.id } });
  await prisma.marketBuyer.deleteMany({ where: { email } });
});
