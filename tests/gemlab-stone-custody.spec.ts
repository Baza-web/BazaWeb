import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { DEMO_ACCOUNTS, type DemoRole } from "./support/accounts";
import {
  APP_PORT,
  FAKE_KEYS,
  GEMLAB_SUITE_ENABLED,
  SKIP_REASON,
  TEST_ACCOUNTS,
  callAction,
  clearGemLabRows,
  connectKey,
  fakeLab,
  recordServerActions,
  runCron,
  setupGemLabFixtures,
  signedInPage,
  testDb,
  type GemLabFixtures,
  type RecordedAction,
} from "./support/gemlab";

/**
 * Where a stone is while a connected lab certifies it. The lab confirming
 * receipt takes it out of the shop; only a person in the shop brings it back.
 */
test.skip(!GEMLAB_SUITE_ENABLED, SKIP_REASON);
test.describe.configure({ mode: "serial", timeout: 120_000 });

const SHOTS = process.env.GEMLAB_SHOTS_DIR ?? path.join("test-results", "gemlab-stone-custody");

let page: Page;
let fx: GemLabFixtures;
let back: RecordedAction;

const db = () => testDb();
const stone = (key: keyof GemLabFixtures["items"]) => db().inventoryItem.findUniqueOrThrow({ where: { id: fx.items[key].id } });
const trail = async (key: keyof GemLabFixtures["items"]) =>
  (await db().stockMovement.findMany({ where: { itemId: fx.items[key].id }, orderBy: { createdAt: "asc" } })).map((m) => m.type);
const labId = async (key: keyof GemLabFixtures["items"]) =>
  (await db().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items[key].id }, orderBy: { createdAt: "desc" } })).gemlabSubmissionId;

async function shot(name: string, part = page.locator("main")) {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const [suffix, size] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 375, height: 812 }]] as const) {
    await page.setViewportSize(size);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${name} ${suffix}: no sideways scrolling`).toBeLessThanOrEqual(1);
    await page.waitForTimeout(500);
    await part.screenshot({ path: path.join(SHOTS, `${name}-${suffix}.png`), style: "header { position: static !important }" });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function sendRequest(key: keyof GemLabFixtures["items"]) {
  await page.goto(`/inventory/${fx.items[key].id}`, { waitUntil: "networkidle" });
  const card = page.locator("section", { has: page.getByRole("heading", { name: "Lab certificates", exact: true }) });
  await card.getByRole("button", { name: "Send to GRL for certification" }).click();
  await card.getByRole("button", { name: "Send request" }).click();
  await expect(card.getByText("Requested — deliver the stone to the lab")).toBeVisible();
}

const whereNow = () => page.locator('section[aria-labelledby="custody-now"]');
const onShopPage = async () => {
  const response = await page.goto(`http://${fx.businessA.slug}.localhost:${APP_PORT}/shop/${fx.items.request.sku}`);
  return response!.status();
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(480_000);
  fx = await setupGemLabFixtures();
  await fakeLab.reset();
  page = await signedInPage(browser, DEMO_ACCOUNTS.OWNER);
  page.on("dialog", (dialog) => dialog.accept());
  await connectKey(page, FAKE_KEYS.full);
});

test.afterAll(async () => {
  await fakeLab.reset().catch(() => {});
  await clearGemLabRows(fx.items);
  await db().editRequest.deleteMany({ where: { entityId: { in: Object.values(fx.items).map((i) => i.id) } } });
  await db().inventoryItem.updateMany({ where: { id: { in: Object.values(fx.items).map((i) => i.id) } }, data: { status: "IN_STOCK", quantity: 1 } });
  await page?.context().close();
});

test("sending a request moves nothing: the stone is still in the shop", async () => {
  await sendRequest("request");
  expect((await stone("request")).status).toBe("IN_STOCK");
  expect(await trail("request")).toEqual([]);
  expect(await onShopPage()).toBe(200);
});

test("when the lab confirms it has the stone, it shows as At lab everywhere and can't be sold", async ({ request }) => {
  await fakeLab.receive(await labId("request"));
  expect((await runCron(request)).status).toBe(200);
  expect((await stone("request")).status).toBe("AT_LAB");
  expect(await trail("request")).toEqual(["SENT_TO_LAB"]);

  // A second refresh with no news adds nothing.
  await runCron(request);
  expect(await trail("request")).toEqual(["SENT_TO_LAB"]);

  expect(await onShopPage(), "the public shop doesn't offer a stone that is away").toBe(404);
  await page.goto("/sales/new", { waitUntil: "networkidle" });
  expect(await page.content()).not.toContain(fx.items.request.sku);

  await page.goto("/inventory/where?tab=labs", { waitUntil: "networkidle" });
  await expect(page.locator("table").getByText(fx.items.request.sku)).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(`${fx.items.request.sku}.* GRL S-GRL-`) })).toBeVisible();
  await shot("04-where-is-my-stock-at-lab");

  await page.goto(`/inventory/${fx.items.request.id}`, { waitUntil: "networkidle" });
  await expect(whereNow().getByText("At lab GRL")).toBeVisible();
  await whereNow().getByText("Stone is back from GRL").click();
  await expect(whereNow().getByText(/hasn't finished with this stone yet/)).toBeVisible();
});

test("the lab finishing doesn't bring the stone home — someone in the shop does", async ({ request }) => {
  await fakeLab.certify(await labId("request"));
  await runCron(request);
  expect((await stone("request")).status).toBe("AT_LAB");
  expect(await trail("request")).toEqual(["SENT_TO_LAB"]);

  await page.goto(`/inventory/${fx.items.request.id}`, { waitUntil: "networkidle" });
  await whereNow().getByText("Stone is back from GRL").click();
  await shot("05-stone-is-back", whereNow());
  const calls = recordServerActions(page);
  await whereNow().getByRole("button", { name: "Stone is back", exact: true }).click();
  await expect(whereNow().getByText(/^In the shop/)).toBeVisible();
  back = calls.at(-1)!;

  expect((await stone("request")).status).toBe("IN_STOCK");
  const last = await db().stockMovement.findFirstOrThrow({ where: { itemId: fx.items.request.id }, orderBy: { createdAt: "desc" } });
  expect(last.type).toBe("BACK_FROM_LAB");
  expect(last.note).toMatch(/^Certificate no\. GRL-/);
  await shot("06-back-with-certificate");
  expect(await onShopPage()).toBe(200);

  // Pressing it twice (or on a stone that isn't away) does nothing.
  await page.goto("/dashboard");
  const again = await callAction(page, back, back.body);
  expect(again.text).toContain("isn't at a connected lab any more");
  expect(await trail("request")).toEqual(["SENT_TO_LAB", "BACK_FROM_LAB"]);
});

test("people who can't manage that stone are refused by direct call", async ({ browser, request }) => {
  await sendRequest("authz");
  await fakeLab.receive(await labId("authz"));
  await runCron(request);
  expect((await stone("authz")).status).toBe("AT_LAB");
  const body = back.body.split(fx.items.request.id).join(fx.items.authz.id);
  expect(body, "the recorded call names the stone").toContain(fx.items.authz.id);

  const refused: { who: string; account: { email: string; password: string } }[] = [
    ...(["ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as DemoRole[]).map((role) => ({ who: role, account: DEMO_ACCOUNTS[role] })),
    { who: "manager of another branch", account: TEST_ACCOUNTS.branchBManager },
    { who: "Owner of another business", account: TEST_ACCOUNTS.otherOwner },
  ];
  for (const { who, account } of refused) {
    const other = await signedInPage(browser, account);
    expect((await callAction(other, back, body)).status, `${who} is refused`).toBe(500);
    expect((await stone("authz")).status, who).toBe("AT_LAB");
    await other.context().close();
  }
  expect(await trail("authz")).toEqual(["SENT_TO_LAB"]);

  // Control: Sales in the stone's own branch may.
  const sales = await signedInPage(browser, DEMO_ACCOUNTS.SALES);
  const ok = await callAction(sales, back, body);
  expect(ok.text).toContain("is back in stock");
  expect((await stone("authz")).status).toBe("IN_STOCK");
  expect(await trail("authz")).toEqual(["SENT_TO_LAB", "LAB_CANCELLED"]);
  await sales.context().close();
});

test("a reserved stone keeps its status, and a line of several pieces isn't taken off sale", async ({ request }) => {
  await sendRequest("link");
  await sendRequest("mismatch");
  await db().inventoryItem.update({ where: { id: fx.items.link.id }, data: { status: "RESERVED" } });
  await db().inventoryItem.update({ where: { id: fx.items.mismatch.id }, data: { quantity: 3 } });
  await fakeLab.receive(await labId("link"));
  await fakeLab.receive(await labId("mismatch"));
  await runCron(request);
  expect((await stone("link")).status).toBe("RESERVED");
  expect((await stone("mismatch")).status).toBe("IN_STOCK");
  expect(await trail("link")).toEqual([]);
  expect(await trail("mismatch")).toEqual([]);
});

test("a status change asked for earlier can't be approved over a stone that is now at the lab", async ({ request }) => {
  await sendRequest("leak");
  const manager = await db().staff.findFirstOrThrow({ where: { email: DEMO_ACCOUNTS.MANAGER.email } });
  const edit = await db().editRequest.create({
    data: {
      businessId: fx.businessA.id,
      entityType: "INVENTORY",
      entityId: fx.items.leak.id,
      entityLabel: fx.items.leak.sku,
      fieldSummary: "Status: In stock → Reserved",
      proposedData: { status: "RESERVED" },
      requestedById: manager.id,
    },
  });
  await fakeLab.receive(await labId("leak"));
  await runCron(request);
  await page.goto("/edit-requests", { waitUntil: "networkidle" });
  const mine = page.locator(".card, li, tr", { hasText: fx.items.leak.sku }).last();
  await mine.getByRole("button", { name: /Approve/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: 'This item is "At lab" now' })).toBeVisible();
  expect((await stone("leak")).status).toBe("AT_LAB");
  expect((await db().editRequest.findUniqueOrThrow({ where: { id: edit.id } })).status).toBe("PENDING");
});

test("scanning a printed sticker in Where is my stock opens that stone", async () => {
  await page.goto(`/inventory/${fx.items.request.id}`, { waitUntil: "networkidle" });
  const code = (await db().qRCode.findFirst({ where: { inventoryItemId: fx.items.request.id } }))?.code;
  test.skip(!code, "this test item has no printed code");
  await page.goto(`/inventory/where?scan=${encodeURIComponent(`https://verify.baza-boutique.com/q/${code}`)}`, { waitUntil: "networkidle" });
  expect(page.url()).toContain(`/inventory/${fx.items.request.id}`);
});
