import { expect, test } from "@playwright/test";
import { loginAs } from "./support/accounts";

/** The lists staff use most, on a phone: rows that open with a tap, and the rest behind two buttons. */
test("on a phone the stock list shows pieces first, and a tap opens one", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, "OWNER");
  for (const list of ["inventory", "sales", "customers"]) {
    await page.goto(`/${list}`);
    const row = page.locator(".phone-rows tr[data-print-row]").first();
    await expect(row).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // Tick boxes only while the buttons that use them are open.
    await expect(row.getByRole("checkbox")).toBeHidden();
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
    await page.getByRole("button", { name: "More" }).click();
    await expect(row.getByRole("checkbox")).toBeVisible();
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeVisible();
    await row.getByRole("checkbox").uncheck();
    await expect(page).toHaveURL(new RegExp(`/${list}$`));
    await page.getByRole("button", { name: "More" }).click();
    const box = (await row.boundingBox())!;
    await page.mouse.click(box.x + box.width - 30, box.y + box.height - 6);
    await expect(page).toHaveURL(new RegExp(`/${list}/.+`));
  }
});

test("on a phone a filter still filters, and says how many are on", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, "OWNER");
  await page.goto("/inventory");
  await expect(page.getByLabel("Status")).toBeHidden();
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByLabel("Status").selectOption("SOLD");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/status=SOLD/);
  await expect(page.getByRole("button", { name: "Filter 1" })).toBeVisible();
});

test("on a computer everything is on the page, as a table", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/inventory");
  await expect(page.getByRole("button", { name: "More" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Print", exact: true })).toBeVisible();
  await expect(page.getByLabel("Status")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "SKU" })).toBeVisible();
});
