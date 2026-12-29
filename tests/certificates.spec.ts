import { test, expect, type Browser, type Page } from "@playwright/test";
import { loginAs } from "./support/accounts";
import { CERTS, CRON_TOKEN, FAKE_URL, GEMLAB_SUITE_ENABLED, SKIP_REASON, callAction, fakeLab, recordServerActions, runCron, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * The papers of a stone on GemLogOS: "Verify a certificate" for anybody, a
 * partner lab's certificate put on a piece by its QR, reports of other labs
 * with their soft copy, and who may open that copy.
 *
 * Needs the same two programs as the GemLab suites (tests/support/gemlab.ts),
 * with GEMFLOW_HOME_HOST=gemlog.localhost and PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>.
 */
test.skip(!GEMLAB_SUITE_ENABLED, SKIP_REASON);
test.describe.configure({ mode: "serial" });

const db = testDb();
const t = throwaway("papers", db);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
const BADGE = "Certified by a GemLog partner lab";

type Shop = Awaited<ReturnType<typeof t.makeBusiness>>;
let shop: Shop;
let rival: Shop;
let owner: Page;
let platform: Page;
let sapphire: string;
let theirs: string;
let addCertificate: RecordedAction;
let addReport: RecordedAction;
let found: RecordedAction;

const at = (baseURL: string | undefined, to: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${to}`;
const qr = async (number: string) => ((await (await fetch(`${FAKE_URL}/__control/qr/${number}`)).json()) as { url: string }).url;
const picture = async (page: Page, name: string) => {
  if (!process.env.SHOTS_DIR) return;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });
};
const stone = (b: Shop, sku: string, data: object = {}) =>
  db.inventoryItem.create({ data: { businessId: b.id, branchId: b.branchId, sku: `${sku}-${t.run}`, name: `Blue sapphire ${sku} ${t.run}`, category: "LOOSE_STONE", gemstoneType: "Sapphire", caratWeight: 2.01, color: "Blue", treatment: "Unheated", costPrice: 0, sellingPrice: 900, visibility: "PUBLIC", images: ["/market/share.jpg"], ...data } });
async function stranger(browser: Browser) {
  return (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS_DIR ? 2 : 1 })).newPage();
}

test.beforeAll(async ({ browser, baseURL }) => {
  await fakeLab.reset();
  await t.removeAll();
  shop = await t.makeBusiness("free", ["OWNER", "SALES"], { name: `Papers ${t.run}`, tools: ["shop"] });
  rival = await t.makeBusiness("rival", ["OWNER", "SALES", "CRAFTSMAN"], { name: `Rival ${t.run}` });
  sapphire = (await stone(shop, "A")).id;
  theirs = (await stone(rival, "B")).id;
  owner = await t.signIn(browser, "free", "OWNER", process.env.SHOTS_DIR ? 2 : 1);
  platform = await (await browser.newContext({ baseURL })).newPage();
  await loginAs(platform, "OWNER");
});
test.afterAll(async () => {
  await t.removeAll();
  await db.$disconnect();
});

test("anybody can verify a partner lab's certificate, on the marketplace only", async ({ browser, baseURL }) => {
  const page = await stranger(browser);
  expect((await page.goto("/verify"))!.status(), "not on a business's own address").toBe(404);
  await page.goto(at(baseURL, "/"));
  await page.getByRole("contentinfo").getByRole("link", { name: "Verify a certificate" }).click();
  await page.waitForURL("**/verify");
  await page.waitForLoadState("networkidle");
  const ask = async (code: string) => {
    await page.getByLabel(/type the certificate.s number/).fill(code);
    await page.getByRole("button", { name: "Check" }).click();
  };
  await ask("<b>");
  await expect(page.locator("#code-problem")).toContainText("isn't a certificate");
  await ask(await qr(CERTS.sapphire));
  await expect(page.getByRole("heading", { name: BADGE })).toBeVisible();
  await expect(page.getByText("Gem Research Lab Ceylon")).toBeVisible();
  await expect(page.getByText("2.01 ct")).toBeVisible();
  await expect(page.getByRole("link", { name: /See it at the lab/ })).toHaveAttribute("href", `https://gemlab.baza-boutique.com/verify/${CERTS.sapphire}`);
  await picture(page, "verify-phone");
  await ask("GRL-2099-000001");
  await expect(page.getByRole("heading", { name: "No partner lab knows this certificate" })).toBeVisible();
  await ask(CERTS.revoked);
  await expect(page.getByRole("heading", { name: "The lab has withdrawn this certificate" })).toBeVisible();
  await expect(page.getByRole("heading", { name: BADGE })).toHaveCount(0);
  await ask(CERTS.markup);
  await expect(page.getByText('<img src=x onerror="alert(1)">')).toBeVisible();
  await fakeLab.failure("down");
  await ask(CERTS.sapphire);
  await expect(page.locator("#code-problem")).toContainText("didn't answer");
  await fakeLab.failure("none");
  await page.context().close();
});

test("a seller puts it on the piece by the QR, and only on the stone it is about", async ({ browser, baseURL }) => {
  const calls = recordServerActions(owner);
  await owner.goto(`/my-shop/${sapphire}`, { waitUntil: "networkidle" });
  const scan = async (code: string) => {
    await owner.locator("#paper-code").fill(code);
    await owner.getByRole("button", { name: "Check it and put it on the piece" }).click();
  };
  const problem = owner.locator("#code-problem");
  await scan(CERTS.sapphire);
  await expect(problem, "anybody can read a number off a photo").toContainText("Scan the QR on it instead");
  await scan(await qr(CERTS.padparadscha));
  await expect(problem).toContainText("The certificate says 1.09 ct, and this piece says 2.01 ct.");
  await scan(await qr(CERTS.revoked));
  await expect(problem).toContainText("has withdrawn certificate");
  expect(await db.gemLabCertificateLink.count({ where: { businessId: shop.id } })).toBe(0);
  await scan(await qr(CERTS.sapphire));
  await expect(owner.getByText("Buyers see this on your piece.")).toBeVisible();
  addCertificate = calls.at(-1)!;
  const link = await db.gemLabCertificateLink.findFirstOrThrow({ where: { businessId: shop.id } });
  expect(link).toMatchObject({ publicCheck: true, inventoryItemId: sapphire, certificateNumber: CERTS.sapphire });
  expect(JSON.stringify(link), "the code in the QR is never kept").not.toContain("Fake");
  await picture(owner, "papers-card-phone");

  const page = await stranger(browser);
  await page.goto(at(baseURL, `/listing/${sapphire}`));
  await expect(page.getByText(BADGE, { exact: true })).toBeVisible();
  await expect(page.getByText("Gem Research Lab Ceylon", { exact: true })).toBeVisible();
  await picture(page, "listing-badge-phone");
  await page.context().close();
});

test("one certificate stands in one shop", async ({ browser }) => {
  const page = await t.signIn(browser, "rival");
  await page.goto(`/inventory/${theirs}`, { waitUntil: "networkidle" });
  await page.locator("#paper-code").fill(await qr(CERTS.sapphire));
  await page.getByRole("button", { name: "Check it and put it on the piece" }).click();
  await expect(page.locator("#code-problem")).toContainText("Another shop on GemLog shows this certificate");
  expect(await db.gemLabCertificateLink.count({ where: { businessId: rival.id } })).toBe(0);
  // The same call for the other shop's piece, made by hand.
  await callAction(page, addCertificate, addCertificate.body.replaceAll(CERTS.sapphire, CERTS.ruby));
  expect(await db.gemLabCertificateLink.count({ where: { inventoryItemId: sapphire } })).toBe(1);
  await page.context().close();
});

test("a report from outside is the seller's word, and its copy stays private until shown", async ({ browser, baseURL }) => {
  const calls = recordServerActions(owner);
  await owner.reload({ waitUntil: "networkidle" });
  await owner.getByText("Add a report, for example from GRS or GIA").click();
  await owner.getByLabel("Which lab").fill("GemLog partner lab");
  await owner.getByLabel("Report number").fill("GRS2026-12345");
  await owner.getByRole("button", { name: "Add the report" }).click();
  await expect(owner.locator("#labName-new-problem")).toContainText("scan the QR");
  await owner.getByLabel("Which lab").fill("grs");
  await owner.getByLabel(/Soft copy/).setInputFiles({ name: "not.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>") });
  await owner.getByRole("button", { name: "Add the report" }).click();
  await expect(owner.locator("#copy-new-problem")).not.toBeEmpty();
  await owner.getByLabel(/Soft copy/).setInputFiles({ name: "grs.pdf", mimeType: "application/pdf", buffer: PDF });
  await owner.getByRole("button", { name: "Add the report" }).click();
  await expect(owner.getByText("GRS report, No. GRS2026-12345")).toBeVisible();
  addReport = calls.at(-1)!;
  const report = await db.stoneReport.findFirstOrThrow({ where: { businessId: shop.id } });
  expect(report).toMatchObject({ labName: "GRS", showCopy: false, checkedAt: null });

  const page = await stranger(browser);
  const copy = `/api/stone-report/${report.id}`;
  const status = async (who: Page) => (await who.request.get(new URL(copy, baseURL).href)).status();
  await page.goto(at(baseURL, `/listing/${sapphire}`));
  await expect(page.getByText("GRS report, says the seller")).toBeVisible();
  await expect(page.getByText("Verified by GRS")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Open the seller.s copy/ })).toHaveCount(0);
  expect(await status(page), "nobody signed in").toBe(404);
  const other = await t.signIn(browser, "rival");
  expect(await status(other), "another business").toBe(404);
  const mine = await owner.request.get(new URL(copy, baseURL).href);
  expect([mine.status(), mine.headers()["content-type"], mine.headers()["cache-control"]]).toEqual([200, "application/pdf", "private, no-store"]);
  expect((await mine.body()).equals(PDF)).toBe(true);

  // Another business adds one to this piece by hand, and is refused.
  await callAction(other, addReport, addReport.body);
  expect(await db.stoneReport.count({ where: { inventoryItemId: sapphire } })).toBe(1);

  await owner.getByText("Change it").click();
  await owner.getByLabel("Buyers may open the soft copy").first().check();
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("Buyers can open the soft copy.")).toBeVisible();
  expect(await status(page), "shown on a piece that is for sale").toBe(200);
  await db.inventoryItem.update({ where: { id: sapphire }, data: { visibility: "SHOP" } });
  expect(await status(page), "the piece is hidden").toBe(404);
  await db.inventoryItem.update({ where: { id: sapphire }, data: { visibility: "PUBLIC" } });
  await other.context().close();
  await page.context().close();
});

test("a role that may not see certificates gets neither the page nor the copy", async ({ browser, baseURL }) => {
  const report = await db.stoneReport.create({ data: { businessId: rival.id, inventoryItemId: theirs, labName: "GIA", reportNumber: `52${t.run}`, copy: { create: { businessId: rival.id, mime: "application/pdf", size: PDF.length, bytes: PDF } } } });
  const url = new URL(`/api/stone-report/${report.id}`, baseURL).href;
  const craftsman = await t.signIn(browser, "rival", "CRAFTSMAN");
  await craftsman.goto("/certificates");
  await expect(craftsman.getByText("Your role can't see the certificates.")).toBeVisible();
  await expect(craftsman.getByText("GIA")).toHaveCount(0);
  expect((await craftsman.request.get(url)).status()).toBe(404);
  const sales = await t.signIn(browser, "rival", "SALES");
  await sales.goto("/certificates");
  await expect(sales.getByText(/GIA report, No\. 52/)).toBeVisible();
  expect((await sales.request.get(url)).status()).toBe(200);
  await craftsman.context().close();
  await sales.context().close();
});

test("only the platform owner says that a report was found at its lab, and another weight takes it back", async ({ browser, baseURL }) => {
  const calls = recordServerActions(platform);
  await platform.goto("/platform-admin/shops", { waitUntil: "networkidle" });
  const card = platform.locator("article").filter({ hasText: "GRS2026-12345" });
  await expect(card.getByRole("link", { name: "Open the soft copy" })).toBeVisible();
  const yes = card.getByRole("button", { name: /Found it/ });
  await yes.click();
  await expect(card.getByText("Tick that you have looked it up")).toBeVisible();
  await card.getByLabel(/I looked it up/).check();
  found = { ...calls.at(-1)! };
  await yes.click();
  await expect.poll(async () => (await db.stoneReport.findFirstOrThrow({ where: { businessId: shop.id } })).checkedAt).not.toBeNull();
  found = calls.at(-1)!;
  const page = await stranger(browser);
  await page.goto(at(baseURL, `/listing/${sapphire}`));
  await expect(page.getByText("Verified by GRS", { exact: true })).toBeVisible();

  await db.stoneReport.updateMany({ where: { businessId: shop.id }, data: { checkedAt: null } });
  await owner.goto("/my-shop");
  await callAction(owner, found, found.body);
  expect((await db.stoneReport.findFirstOrThrow({ where: { businessId: shop.id } })).checkedAt, "a seller can't say it").toBeNull();

  await db.stoneReport.updateMany({ where: { businessId: shop.id }, data: { checkedAt: new Date(), checkedCarats: 2.01 } });
  await db.inventoryItem.update({ where: { id: sapphire }, data: { caratWeight: 3.4 } });
  await page.reload();
  await expect(page.getByText("GRS report, says the seller")).toBeVisible();
  await expect(page.getByText(BADGE, { exact: true }), "the partner lab's certificate is about 2.01 ct").toHaveCount(0);
  await db.inventoryItem.update({ where: { id: sapphire }, data: { caratWeight: 2.01 } });
  await page.context().close();
});

test("everything in one place, and gone from the listing when the lab withdraws it", async ({ browser, baseURL, request }) => {
  await owner.goto("/certificates", { waitUntil: "networkidle" });
  await expect(owner.getByText(BADGE)).toBeVisible();
  await expect(owner.getByText("GRS report, No. GRS2026-12345")).toBeVisible();
  await picture(owner, "certificates-phone");

  await fakeLab.revokeCertificate(CERTS.sapphire);
  await db.gemLabCertificateLink.updateMany({ where: { businessId: shop.id }, data: { lastSyncedAt: new Date(Date.now() - 21 * 60 * 60 * 1000) } });
  expect((await request.get("/api/cron/gemlab-refresh?token=wrong")).status()).toBe(403);
  expect(CRON_TOKEN).not.toBe("");
  expect((await runCron(request)).status).toBe(200);
  expect((await db.gemLabCertificateLink.findFirstOrThrow({ where: { businessId: shop.id } })).status).toBe("REVOKED");
  const page = await stranger(browser);
  await page.goto(at(baseURL, `/listing/${sapphire}`));
  await expect(page.getByText(BADGE, { exact: true })).toHaveCount(0);
  await owner.reload();
  await expect(owner.getByText("Withdrawn by the lab")).toBeVisible();
  await page.context().close();
});
