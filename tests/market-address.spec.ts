import { expect, test } from "@playwright/test";

/**
 * GemLog Marketplace at an address of its own (MARKET_HOST), apart from GemLog
 * OS (GEMFLOW_HOME_HOST). Start the app and this suite with
 * GEMFLOW_HOME_HOST=gemlog.localhost MARKET_HOST=mpgem.localhost.
 */
test.skip(process.env.MARKET_HOST !== "mpgem.localhost", "start the app and this suite with MARKET_HOST=mpgem.localhost");

const at = (host: string, baseURL: string | undefined, path: string) => `http://${host}.localhost:${new URL(baseURL!).port}${path}`;

test("each address has its own front page, and they lead to each other", async ({ page, baseURL }) => {
  await page.goto(at("mpgem", baseURL, "/"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/See the stone/);
  await expect(page).toHaveTitle("GemLog Marketplace");
  await page.goto(at("gemlog", baseURL, "/"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One stone, its whole life on one page.");
  await expect(page).toHaveTitle("GemLog OS");
  await expect(page.getByRole("banner").getByRole("link", { name: "GemLog Marketplace" })).toHaveAttribute("href", "https://mpgem.localhost/");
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
  await page.setExtraHTTPHeaders({ "x-gemflow-home": "1", "x-gemflow-os": "1" });
  await page.goto(at("nowhere", baseURL, "/"));
  await expect(page).toHaveURL(/\/login/);
});
