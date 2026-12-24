import http from "node:http";
import { expect as baseExpect, test } from "@playwright/test";
import type { Prisma } from "@prisma/client";
import { testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * "Update now" in Settings: published rates arrive, the change since the day
 * before shows, stones priced in dollars follow, and nothing is lost when the
 * source is down. (src/instrumentation.ts does the same by itself every day.)
 *
 * The published rates are shared by every business, so they are put aside and
 * put back. Needs the app started with EXCHANGE_RATE_URL=http://localhost:4620/usd.json
 * and nothing else listening on 4620; run it alone.
 */
const SOURCE = process.env.EXCHANGE_RATE_URL ?? "";
test.skip(SOURCE !== "http://localhost:4620/usd.json", "needs the app reading its rates from localhost:4620");

const expect = baseExpect.configure({ timeout: 20_000 });
test.describe.configure({ mode: "serial", timeout: 120_000 });

const db = testDb();
const tw = throwaway("rates-update-test", db);
let shop: Awaited<ReturnType<typeof tw.makeBusiness>>;
let kept: Awaited<ReturnType<typeof db.exchangeRateDay.findMany>> = [];

let answer: { status: number; body: unknown } = { status: 200, body: {} };
let asked = 0;
const source = http.createServer((_req, res) => {
  asked++;
  res.writeHead(answer.status, { "Content-Type": "application/json" }).end(JSON.stringify(answer.body));
});

const today = new Date(new Date().toISOString().slice(0, 10));
const yesterday = new Date(today.getTime() - 86_400_000);
const file = (lkr: number) => ({ status: 200, body: { date: today.toISOString().slice(0, 10), usd: { thb: 34, lkr, eur: 0.86 } } });

test.beforeAll(async () => {
  await tw.removeAll();
  shop = await tw.makeBusiness("a", ["OWNER", "ADMIN", "SALES"], { name: "Rates Test" });
  kept = await db.exchangeRateDay.findMany();
  await db.exchangeRateDay.deleteMany();
  await new Promise<void>((ready) => source.listen(4620, ready));
});
test.afterAll(async () => {
  source.close();
  await db.exchangeRateDay.deleteMany();
  await db.exchangeRateDay.createMany({ data: kept.map((r) => ({ ...r, perUsd: r.perUsd as Prisma.InputJsonValue })) });
  await tw.removeAll();
});

test("Update now brings the rates in, shows the change, and moves a stone priced in dollars", async ({ browser }) => {
  const owner = await tw.signIn(browser, "a", "OWNER", 2);
  const card = owner.locator("#currency");
  const update = card.getByRole("button", { name: "Update now" });
  await owner.goto("/settings", { waitUntil: "networkidle" });
  await expect(card.getByText("No rates have arrived yet.")).toBeVisible();

  await db.exchangeRateDay.create({ data: { day: yesterday, perUsd: { THB: 34, LKR: 300, EUR: 0.86 }, fetchedAt: yesterday } });
  const stone = await db.inventoryItem.create({
    data: { sku: "RATE-1", name: "Sapphire", category: "LOOSE_STONE", costPrice: 1, sellingPrice: 30_000, priceCurrency: "USD", sellingPriceCurrency: 100, businessId: shop.id, branchId: shop.branchId },
  });
  answer = file(303);
  await update.click();
  await expect(owner.getByText("Exchange rates updated.")).toBeVisible();
  await expect(card.getByText("1 USD = 303 LKR")).toBeVisible();
  await expect(card.getByText("1.00%").first()).toBeVisible();
  expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: stone.id } })).sellingPrice).toBe(30_300);
  await card.scrollIntoViewIfNeeded();
  await tw.shot(owner, "rates");
  await tw.shot(owner, "rates-phone", 390, 844);

  const before = asked;
  await update.click();
  await expect(owner.getByText("You already have the latest exchange rates.")).toBeVisible();
  expect(asked, "a second press does not ask the source again").toBe(before);
});

test("when the source is down the last rates stay, and the owner is told", async ({ browser }) => {
  await db.exchangeRateDay.updateMany({ data: { fetchedAt: yesterday } });
  answer = { status: 500, body: {} };
  const owner = await tw.signIn(browser, "a");
  await owner.goto("/settings", { waitUntil: "networkidle" });
  await owner.getByRole("button", { name: "Update now" }).click();
  await expect(owner.getByText("New exchange rates could not be fetched.")).toBeVisible();
  await expect(owner.locator("#currency").getByText("1 USD = 303 LKR")).toBeVisible();
});

test("only the owner can: another role's sign-in is refused on the button itself", async ({ browser }) => {
  answer = file(309);
  for (const role of ["ADMIN", "SALES"]) {
    const owner = await tw.signIn(browser, "a");
    await owner.goto("/settings", { waitUntil: "networkidle" });
    const other = await tw.signIn(browser, "a", role);
    await other.goto("/settings", { waitUntil: "networkidle" });
    await expect(other.getByRole("button", { name: "Update now" })).toHaveCount(0);
    // The owner's open page, now sent with the other person's sign-in.
    const cookies = await other.context().cookies();
    await owner.context().clearCookies();
    await owner.context().addCookies(cookies);
    const before = asked;
    await owner.getByRole("button", { name: "Update now" }).click();
    await owner.waitForLoadState("networkidle");
    await owner.waitForTimeout(500);
    expect(asked, role).toBe(before);
    expect(await db.exchangeRateDay.count({ where: { fetchedAt: { gt: yesterday } } }), role).toBe(0);
  }
});
