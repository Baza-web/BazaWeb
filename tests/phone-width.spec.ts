import { expect, test } from "@playwright/test";
import { loginAs } from "./support/accounts";

/** On a phone no everyday page may scroll sideways, and no amount may be cut in the middle. */
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("everyday pages fit a phone", async ({ page }) => {
  test.setTimeout(240_000);
  await loginAs(page, "OWNER");
  for (const path of [
    "/dashboard", "/inventory", "/inventory/new", "/inventory/marketplace", "/inventory/where", "/inventory/booths",
    "/inventory/recutting", "/inventory/lab-trips", "/certification", "/customers", "/sales", "/sales/new", "/brokers",
    "/settings", "/account", "/inbox", "/notifications", "/accounting", "/reports", "/purchasing", "/repairs", "/name-necklaces", "/name-necklaces?name=Basith&design=5", "/orders",
    "/staff", "/branches", "/tasks", "/targets", "/leave", "/attendance", "/roster", "/activity", "/qr", "/travel",
  ]) {
    await page.goto(path, { waitUntil: "networkidle" });
    expect(new URL(page.url()).pathname, `${path} opens`).toBe(path.split("?")[0]);
    // The browser zooms out to fit whatever is too wide, so the window itself grows.
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect.soft(width, `${path} is ${width}px wide on a 390px phone`).toBeLessThanOrEqual(390);
  }
});

test("a customer's page fits a phone", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/customers");
  await page.locator('a[href^="/customers/c"]').first().click();
  await page.waitForURL(/\/customers\/c/);
  await expect(page.getByRole("tab").or(page.getByRole("link", { name: "Timeline" })).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1200, height: 800 }, isMobile: false, hasTouch: false });

  test("in a new sale the piece can be read, and quantity and price are the small boxes", async ({ page }) => {
    await loginAs(page, "OWNER");
    await page.goto("/sales/new", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add item" }).click();
    const width = async (name: string | RegExp) => (await page.getByLabel(name, { exact: typeof name === "string" }).first().boundingBox())!.width;
    expect(await width("Piece")).toBeGreaterThan(250);
    expect(await width("Quantity")).toBeLessThan(120);
    expect(await width(/^Price each/)).toBeLessThan(140);
  });
});
