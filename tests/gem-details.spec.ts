import { test, expect, type Request } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import { throwaway } from "./support/throwaway";

/**
 * Colour, origin, treatment and measurements of a stone, from the form to every
 * place a buyer reads them. Public pages need TENANT_SUBDOMAIN_SUFFIX=.localhost
 * and GEMFLOW_HOME_HOST=gemlog.localhost, like marketplace.spec.ts.
 */
const prisma = new PrismaClient();
const { run, makeBusiness, signIn, removeAll, shot } = throwaway("gdt", prisma);
const scale = process.env.SHOTS_DIR ? 2 : 1;
type Made = Awaited<ReturnType<typeof makeBusiness>>;
let trader: Made, dealer: Made;
let stoneId = "", plainId = "", linkId = "";
const NAME = `Kandy sapphire ${run}`;

const publicUrl = (baseURL: string | undefined, sub: string, path: string) => `http://${sub}.localhost:${new URL(baseURL!).port}${path}`;
const stone = (id: string) => prisma.inventoryItem.findUniqueOrThrow({ where: { id } });

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  trader = await makeBusiness("trader", ["OWNER", "SALES", "CREATIVE"], { name: `Details trader ${run}`, currency: "USD", tradeApprovedAt: new Date() });
  dealer = await makeBusiness("dealer", ["OWNER"], { name: `Details dealer ${run}`, currency: "USD", tradeApprovedAt: new Date() });
  await prisma.inventoryAttributeOption.create({ data: { businessId: trader.id, kind: "GEMSTONE_TYPE", name: "Sapphire" } });
  plainId = (await prisma.inventoryItem.create({ data: { businessId: trader.id, branchId: trader.branchId, sku: `GDT-${run}-2`, name: `Plain stone ${run}`, category: "LOOSE_STONE", gemstoneType: "Sapphire", caratWeight: 2.05, color: "Royal blue", costPrice: 10, sellingPrice: 50 } })).id;
});
test.afterAll(async () => {
  await removeAll();
  await prisma.$disconnect();
});

test("the owner adds a stone with its details, and they are on its page", async ({ browser }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto("/inventory/new/gemstone", { waitUntil: "networkidle" });
  await page.fill('input[name="sku"]', `GDT-${run}-1`);
  await page.locator('select[name="gemstoneType"]').selectOption("Sapphire");
  await page.fill('input[name="name"]', NAME);
  await page.fill('input[name="caratWeight"]', "2.1");
  await page.getByLabel("Colour").fill("Royal blue");
  await page.getByLabel("Origin").fill("Sri Lanka");
  await page.getByLabel("Treatment").fill("Unheated");
  await page.getByLabel("Measurements (mm)").fill("8.1x6.5*4.2 mm");
  await page.fill('input[name="costPrice"]', "900");
  await page.locator('input[name="sellingPrice"]').first().fill("1500");
  await shot(page, "1-new-stone");
  await page.locator('form button[type="submit"]').last().click();
  await page.waitForURL(/\/inventory\/c[a-z0-9]+$/);
  stoneId = page.url().split("/").pop()!;
  expect(await stone(stoneId)).toMatchObject({ color: "Royal blue", origin: "Sri Lanka", treatment: "Unheated", dimensionsMm: "8.1 × 6.5 × 4.2" });
  await expect(page.getByText("8.1 × 6.5 × 4.2 mm")).toBeVisible();
  await page.context().close();
});

test("a salesperson's change waits for approval and says what changes; clearing a box clears it", async ({ browser }) => {
  const sales = await signIn(browser, "trader", "SALES");
  await sales.goto(`/inventory/${stoneId}`, { waitUntil: "networkidle" });
  await sales.locator('input[name="color"]').fill("Cornflower blue");
  await sales.locator('input[name="dimensionsMm"]').fill("");
  await sales.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => prisma.editRequest.count({ where: { entityId: stoneId, status: "PENDING" } })).toBe(1);
  expect((await prisma.editRequest.findFirstOrThrow({ where: { entityId: stoneId } })).fieldSummary).toBe("Colour: Royal blue → Cornflower blue; Measurements (mm): 8.1 × 6.5 × 4.2 → none");
  expect((await stone(stoneId)).color).toBe("Royal blue");
  await sales.context().close();

  const owner = await signIn(browser, "trader");
  await owner.goto("/edit-requests");
  await owner.getByRole("button", { name: /approve/i }).first().click();
  await expect.poll(() => stone(stoneId)).toMatchObject({ color: "Cornflower blue", origin: "Sri Lanka", dimensionsMm: null });
  await owner.context().close();
});

test("buyers read them on the shop, the sticker page, the marketplace and the trade room", async ({ browser, baseURL }) => {
  await prisma.inventoryItem.update({ where: { id: stoneId }, data: { visibility: "PUBLIC", dimensionsMm: "8.1 × 6.5 × 4.2" } });
  await prisma.inventoryItem.update({ where: { id: plainId }, data: { visibility: "TRADE" } });
  const line = "Cornflower blue · Sri Lanka · Unheated";
  const buyer = await (await browser.newContext({ deviceScaleFactor: scale })).newPage();
  await buyer.goto(publicUrl(baseURL, trader.slug, "/shop"));
  // A card holds the four facts a buyer compares; colour and size are on the piece's own page.
  const label = async () => { for (const text of ["2.1 ct", "Unheated", "Sri Lanka", "No report shown"]) await expect(buyer.locator("article", { hasText: NAME }).getByText(text, { exact: true })).toBeVisible(); };
  await label();
  await expect(buyer.getByText(`Plain stone ${run}`)).toHaveCount(0);
  await buyer.goto(publicUrl(baseURL, trader.slug, `/shop/GDT-${run}-1`));
  for (const text of ["Cornflower blue", "Sri Lanka", "Unheated", "8.1 × 6.5 × 4.2 mm"]) await expect(buyer.getByText(text, { exact: true })).toBeVisible();
  await expect(buyer.getByText("Details are stated by the seller.", { exact: false })).toBeVisible();
  await shot(buyer, "2-shop-phone", 390, 844);
  await buyer.goto(publicUrl(baseURL, "gemlog", "/?all=1"));
  await label();

  const qr = await prisma.qRCode.findFirstOrThrow({ where: { inventoryItemId: stoneId } });
  await buyer.goto(`/q/${qr.code}`);
  await expect(buyer.getByText("Cornflower blue")).toBeVisible();
  await buyer.context().close();

  const other = await signIn(browser, "dealer", "OWNER", scale);
  await other.goto("/trade?q=sri%20lanka");
  await expect(other.getByText(NAME)).toBeVisible();
  await expect(other.getByText(line).first()).toBeVisible();
  // Treatment decides the price: a dealer is told when the owner hasn't stated it.
  await other.goto(`/trade/${plainId}`);
  await expect(other.getByText("Not stated, ask the seller")).toBeVisible();
  await shot(other, "3-trade-stone");
  await other.context().close();
});

test("a sticker can carry them", async ({ browser }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto(`/inventory/labels?ids=${stoneId}`, { waitUntil: "networkidle" });
  await expect(page.getByText("Cornflower blue · Sri Lanka · Unheated")).toHaveCount(0);
  await page.getByLabel("Colour, origin, treatment").check();
  await expect(page.getByText("Cornflower blue · Sri Lanka · Unheated").first()).toBeAttached();
  await shot(page, "4-sticker");
  await page.context().close();
});

test("a lab certificate fills only the empty boxes, and only for the shop's own people", async ({ browser }) => {
  const subject = { kind: "GEMSTONE", species: "Natural corundum", variety: "Sapphire", color: "Blue", origin: "Not requested", treatment: "No indication of heating", dimensionsMm: "8.10 x 6.20 x 4.10", shape: "Oval", weightCarats: "2.05", cut: null, transparency: null, description: null };
  linkId = (await prisma.gemLabCertificateLink.create({
    data: { businessId: trader.id, inventoryItemId: plainId, certificateNumber: `GDT-${run}`, type: "GEMSTONE_IDENTIFICATION", status: "ISSUED", issuedAt: new Date(), laboratoryName: "Test Laboratory", subject, lastSyncedAt: new Date() },
  })).id;

  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto(`/inventory/${plainId}`, { waitUntil: "networkidle" });
  await expect(page.getByText("Empty on this item, but on the certificate: Treatment, Measurements (mm), Shape / cut.")).toBeVisible();
  await shot(page, "5-certificate");

  // Record the real request without letting it through, then send it as people who may not.
  let sent: Request | undefined;
  await page.route(`**/inventory/${plainId}`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent = route.request();
    await route.abort();
  });
  await page.getByRole("button", { name: "Copy to this item" }).click();
  await expect.poll(() => sent?.postData() ?? "").toContain(linkId);
  await page.unroute(`**/inventory/${plainId}`);
  const headers = { "next-action": sent!.headers()["next-action"], "content-type": sent!.headers()["content-type"], accept: "text/x-component" };
  for (const [key, role] of [["dealer", "OWNER"], ["trader", "CREATIVE"]] as const) {
    const intruder = await signIn(browser, key, role);
    const answer = await intruder.request.post(`/inventory/${plainId}`, { headers, data: sent!.postData()! });
    expect(answer.status(), `${key} ${role} must be refused`).toBe(500);
    await intruder.context().close();
  }
  expect((await stone(plainId)).treatment).toBeNull();
  expect(await prisma.editRequest.count({ where: { entityId: plainId } })).toBe(0);

  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Copy to this item" }).click();
  await expect(page.getByText(`Details copied from certificate GDT-${run}.`)).toBeVisible();
  expect(await stone(plainId)).toMatchObject({ color: "Royal blue", origin: null, treatment: "No indication of heating", dimensionsMm: "8.10 × 6.20 × 4.10", cut: "Oval" });
  await expect(page.getByRole("button", { name: "Copy to this item" })).toHaveCount(0);
  expect((await prisma.gemLabCertificateLink.findUniqueOrThrow({ where: { id: linkId } })).subject, "the lab's own findings never change").toEqual(subject);
  await page.context().close();
});

test("recutting removes measurements that no longer fit", async ({ browser }) => {
  const cutter = await prisma.serviceParty.create({ data: { businessId: trader.id, name: `Cutter ${run}`, kind: "CUTTER" } });
  await prisma.inventoryItem.update({ where: { id: plainId }, data: { status: "WITH_CUTTER" } });
  await prisma.recutJob.create({ data: { businessId: trader.id, jobNumber: "RC-001", itemId: plainId, cutterId: cutter.id, sentAt: new Date(), weightSent: 2.05, sentById: trader.staff.OWNER } });
  const page = await signIn(browser, "trader");
  await page.goto(`/inventory/${plainId}`, { waitUntil: "networkidle" });
  const summary = page.locator('details:has(input[name="weightReceived"]) summary');
  if (await summary.count()) await summary.click();
  await page.locator('input[name="weightReceived"]').first().fill("1.9");
  await expect(page.getByText("they no longer fit a recut stone", { exact: false }).first()).toBeVisible();
  await page.locator('form:has(input[name="weightReceived"]) button[type="submit"]').first().click();
  await expect.poll(() => stone(plainId)).toMatchObject({ status: "IN_STOCK", caratWeight: 1.9, dimensionsMm: null, treatment: "No indication of heating" });
  await page.context().close();
});

test("spreadsheets carry them out and in", async ({ browser }) => {
  const page = await signIn(browser, "trader");
  const headersOf = async (path: string) => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await (await page.request.get(path)).body()) as unknown as ExcelJS.Buffer);
    const found: Record<string, number> = {};
    const sheet = workbook.worksheets[0];
    sheet.eachRow((row) => row.eachCell((cell, col) => { if (["Colour", "Origin", "Treatment", "Measurements (mm)", "SKU"].includes(String(cell.value))) found[String(cell.value)] = col; }));
    return { sheet, found };
  };
  const out = await headersOf("/api/export/inventory");
  expect(Object.keys(out.found).sort()).toEqual(["Colour", "Measurements (mm)", "Origin", "SKU", "Treatment"]);
  const colours: string[] = [];
  out.sheet.eachRow((row) => colours.push(String(row.getCell(out.found.Colour).value)));
  expect(colours).toContain("Cornflower blue");
  expect(Object.keys((await headersOf("/api/export/inventory-new-template")).found).sort()).toEqual(["Colour", "Measurements (mm)", "Origin", "SKU", "Treatment"]);
  await page.context().close();
});
