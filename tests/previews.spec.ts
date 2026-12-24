import { test, expect } from "@playwright/test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The saved screens in public/preview (scripts/previews). They are open to anyone with the address.
const PUBLIC = join(__dirname, "../public");
const SYSTEMS = { "gemlab-os": "GemLab OS", dineflow: "DineFlow", slaps: "SLAPS" };

for (const [key, name] of Object.entries(SYSTEMS)) {
  const dir = join(PUBLIC, "preview", key);
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html"));

  test(`${name} preview: every link and file is there, and nothing in it can run or be sent`, () => {
    expect(pages.length).toBeGreaterThan(20);
    for (const file of pages) {
      const html = readFileSync(join(dir, file), "utf8");
      expect(html, file).not.toMatch(/<script|<iframe|javascript:|\son[a-z]+="|http:\/\/localhost|name="\$ACTION|eyJ[\w-]{10,}\./i);
      expect(html, file).toContain('content="noindex"');
      const words = html.replace(/<(style|title)[\s\S]*?<\/\1>|<div id="pv">[\s\S]*$|<svg[\s\S]*?<\/svg>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      expect(words.length, `${file} is not empty`).toBeGreaterThan(60);
      expect(words, `${file} had finished loading`).not.toMatch(/\bloading\b/i);
      for (const [, path] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) expect(path === `/preview/${key}` || existsSync(join(PUBLIC, path)), `${file} → ${path}`).toBe(true);
    }
  });

  test(`${name} preview: opens without signing in, says what it is, and fits a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const blocked: string[] = [];
    page.on("console", (m) => m.type() === "error" && blocked.push(`${m.text()} ${m.location().url}`));
    const res = await page.goto(`/preview/${key}`);
    expect(res?.status()).toBe(200);
    expect(res?.headers()["x-robots-tag"]).toContain("noindex");
    expect(res?.headers()["content-security-policy"]).toContain("default-src 'none'");
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByText("buttons do not work and nothing is saved")).toBeVisible();
    await page.getByRole("link", { name: "Sign in" }).or(page.getByRole("link", { name: "Office sign-in" })).click();
    await page.locator("form a").first().click(); // the sign-in button goes straight to the dashboard
    await expect(page).toHaveURL(/dashboard\.html$/);
    await page.getByText("Preview: all screens").click();
    await expect(page.getByRole("navigation", { name: "Preview screens" }).getByRole("link", { name: "About this preview" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(blocked).toEqual([]);
  });
}

test("no made-up certificate can pass for a real one", async ({ page }) => {
  for (const file of readdirSync(join(PUBLIC, "preview/gemlab-os")).filter((f) => f.endsWith(".html"))) {
    expect(readFileSync(join(PUBLIC, "preview/gemlab-os", file), "utf8"), file).not.toMatch(/GRL-(?:[SGJ]-)?\d{4}-/);
  }
  await page.goto("/preview/gemlab-os/verified.html");
  await expect(page.getByText("This is a made-up certificate")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("SAMPLE-");
});

test("a preview address that does not exist is a normal not-found page", async ({ request }) => {
  expect((await request.get("/preview/something-else")).status()).toBe(404);
});
