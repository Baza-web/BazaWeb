import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, chromium, type Page, type Request } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import QRCode from "qrcode";
import { throwaway } from "./support/throwaway";

/**
 * Show booths: pack, sell there on a phone, void, count back in, close. The
 * camera is real browser code reading a small film of two QR labels (needs
 * ffmpeg; skipped without it). Needs TENANT_SUBDOMAIN_SUFFIX=.localhost, like
 * marketplace.spec.ts.
 */
const prisma = new PrismaClient();
const { run, makeBusiness, signIn, removeAll, shot } = throwaway("bth", prisma);
const scale = process.env.SHOTS_DIR ? 2 : 1;
type Made = Awaited<ReturnType<typeof makeBusiness>>;
let trader: Made, other: Made;
let boothId = "";
const ids: Record<string, string> = {};
const sku = (n: number) => `BTH-${run}-${n}`;
const films = mkdtempSync(join(tmpdir(), "booth-"));
const stone = (n: number) => prisma.inventoryItem.findUniqueOrThrow({ where: { id: ids[n] } });
const line = (n: number) => prisma.boothStone.findFirstOrThrow({ where: { boothId, inventoryItemId: ids[n] } });
const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

/** Each label for a second with an empty second between, as if stones were held up one after another. */
async function filmOf(texts: string[]) {
  const args: string[] = [];
  for (const [i, text] of [...texts.flatMap((t) => [t, ""])].entries()) {
    const png = join(films, `${i}.png`);
    if (text) await QRCode.toFile(png, text, { width: 340, margin: 4 });
    else execFileSync("ffmpeg", ["-y", "-f", "lavfi", "-i", "color=white:s=340x340", "-frames:v", "1", png], { stdio: "ignore" });
    args.push("-loop", "1", "-t", "1", "-i", png);
  }
  const n = texts.length * 2;
  const pad = Array.from({ length: n }, (_, i) => `[${i}]scale=340:340,pad=640:480:150:70:gray,setsar=1,format=yuvj420p[v${i}]`).join(";");
  const out = join(films, "labels.mjpeg");
  execFileSync("ffmpeg", ["-y", ...args, "-filter_complex", `${pad};${Array.from({ length: n }, (_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1[o]`, "-map", "[o]", "-r", "10", "-pix_fmt", "yuvj420p", "-q:v", "3", out], { stdio: "ignore" });
  return out;
}

async function sellPage(page: Page) {
  await page.goto(`/inventory/booths/${boothId}/sell`, { waitUntil: "networkidle" });
}
async function addBySku(page: Page, n: number) {
  await page.getByLabel("Or type a stock number, name or colour").fill(sku(n));
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Stones in this sale").getByRole("status")).toContainText(/added/);
}

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  trader = await makeBusiness("trader", ["OWNER", "SALES", "ACCOUNTANT", "CREATIVE", "CRAFTSMAN"], { name: `Booth trader ${run}`, currency: "USD" });
  other = await makeBusiness("other", ["OWNER"], { name: `Other trader ${run}`, currency: "USD" });
  const add = async (n: number, name: string, more: object) => {
    ids[n] = (
      await prisma.inventoryItem.create({
        data: { businessId: trader.id, branchId: trader.branchId, sku: sku(n), name, category: "LOOSE_STONE", gemstoneType: "Sapphire", costPrice: 100, sellingPrice: 500, visibility: "PUBLIC", ...more },
      })
    ).id;
  };
  await add(1, "Royal blue sapphire", { caratWeight: 2.05, color: "Royal blue", origin: "Sri Lanka", treatment: "Unheated", dimensionsMm: "8.1 × 6.5 × 4.2", sellingPrice: 1500 });
  await add(2, "Padparadscha sapphire", { caratWeight: 1.12, color: "Pinkish orange", origin: "Sri Lanka", sellingPrice: 2400 });
  await add(3, "Yellow sapphire pair", { caratWeight: 1.5, color: "Yellow", quantity: 2, sellingPrice: 300 });
  await add(4, "Star sapphire", { caratWeight: 5.4, color: "Grey blue", sellingPrice: 700 });
  await add(5, "Stays in the office", { caratWeight: 1, sellingPrice: 900 });
  await add(6, "Out at the cutter", { caratWeight: 1, status: "WITH_CUTTER" });
  for (const n of [1, 2]) {
    await prisma.qRCode.create({ data: { businessId: trader.id, code: `${run}${n}x`.padEnd(8, "0").slice(0, 8), label: sku(n), targetType: "PRODUCT", targetId: ids[n], inventoryItemId: ids[n], createdById: trader.staff.OWNER } });
  }
});
test.afterAll(async () => {
  await removeAll();
  await prisma.$disconnect();
  rmSync(films, { recursive: true, force: true });
});

test("the owner opens a booth and packs stones; only stones in the shop are offered", async ({ browser }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto("/inventory/booths", { waitUntil: "networkidle" });
  await page.getByLabel("Name of the show").fill("Bangkok Gems Fair");
  await page.getByLabel("Place and booth number (optional)").fill("Hall 3, booth K12");
  await page.getByLabel("Currency customers pay in there").selectOption("THB");
  await page.getByLabel("First day (optional)").fill("2027-02-22");
  await page.getByLabel("Last day (optional)").fill("2027-02-20");
  await shot(page, "1-open-booth", 390, 844);
  await page.getByRole("button", { name: "Open booth and choose stones" }).click();
  await expect(page.getByText("The last day can't be before the first day.")).toBeVisible();
  await page.getByLabel("Last day (optional)").fill("2027-02-26");
  await page.getByRole("button", { name: "Open booth and choose stones" }).click();
  await page.waitForURL(/\/booths\/c[a-z0-9]+\/take$/);
  boothId = page.url().split("/").at(-2)!;

  await expect(page.getByRole("checkbox")).toHaveCount(5);
  await expect(page.getByText("Out at the cutter")).toHaveCount(0);
  for (const n of [1, 2, 3, 4]) {
    await page.getByRole("searchbox").or(page.locator("#pick-stone")).first().fill(sku(n));
    await page.keyboard.press("Enter");
  }
  await expect(page.getByText("4 of 5")).toBeVisible();
  await shot(page, "2-take-stones", 390, 1080);
  await page.getByRole("button", { name: "Take 4 stones to the booth" }).click();
  await page.waitForURL(new RegExp(`/booths/${boothId}$`));
  for (const n of [1, 2, 3, 4]) expect((await stone(n)).status).toBe("AT_BOOTH");
  expect((await stone(5)).status).toBe("IN_STOCK");
  expect(await prisma.stockMovement.count({ where: { itemId: ids[1], type: "SENT_TO_BOOTH", holderName: "Bangkok Gems Fair" } })).toBe(1);
  await page.context().close();
});

test("the office sees where they are, cannot sell them, and they are off the shop page", async ({ browser, baseURL }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto("/inventory/where?tab=booths", { waitUntil: "networkidle" });
  await expect(page.getByText("Bangkok Gems Fair").filter({ visible: true }).first()).toBeVisible();
  await shot(page, "3-where", 1280, 800);
  await page.goto("/sales/new", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /add item/i }).click();
  const offered = await page.locator("option").allTextContents();
  expect(offered.some((o) => o.includes("Stays in the office"))).toBe(true);
  expect(offered.some((o) => o.includes("Royal blue sapphire"))).toBe(false);
  await page.goto(`http://${trader.slug}.localhost:${new URL(baseURL!).port}/shop`, { waitUntil: "networkidle" });
  await expect(page.getByText("Stays in the office").first()).toBeVisible();
  await expect(page.getByText("Royal blue sapphire")).toHaveCount(0);
  await page.context().close();
});

test("the camera reads one label after another into the sale", async ({ browser, baseURL }) => {
  test.skip(!hasFfmpeg, "needs ffmpeg to film the labels");
  const codes = await prisma.qRCode.findMany({ where: { targetId: { in: [ids[1], ids[2]] } }, orderBy: { label: "asc" } });
  const film = await filmOf([...codes.map((c) => `https://verify.example.com/q/${c.code}`), "https://example.com/q/Unknown1"]);
  const session = await (await signIn(browser, "trader", "SALES")).context().storageState();
  const withCamera = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${film}`] });
  try {
    const page = await (await withCamera.newContext({ storageState: session, baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: scale })).newPage();
    await sellPage(page);
    await page.getByRole("button", { name: "Scan a label" }).click();
    const dialog = page.getByRole("dialog", { name: "Scan labels with the camera" });
    await expect(dialog.getByRole("status")).toContainText(`${sku(1)} Royal blue sapphire`, { timeout: 15_000 });
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/4-camera.png` });
    await expect(dialog.getByRole("status")).toContainText(`${sku(2)} Padparadscha sapphire`, { timeout: 15_000 });
    await expect(dialog.getByRole("status")).toContainText("isn't one of the stones at this booth", { timeout: 15_000 });
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByLabel("Stones in this sale").getByRole("button", { name: /^Remove/ })).toHaveCount(2);
  } finally {
    await withCamera.close();
  }
});

test("a salesperson sells on a phone in baht to a new buyer, then the next customer", async ({ browser }) => {
  const page = await signIn(browser, "trader", "SALES", scale);
  await page.setViewportSize({ width: 390, height: 844 });
  await sellPage(page);
  await addBySku(page, 1);
  await page.locator('input[name="exchangeRate"]').fill("0.03");
  const unusual = page.locator('input[name="rateConfirmed"]'); // only asked when the saved rate is far from the typed one
  if (await unusual.count()) await unusual.check();
  await page.getByLabel("Price in THB").fill("48000");
  await page.getByLabel("Buyer", { exact: true }).selectOption("new");
  await page.getByLabel("Name or company").fill("Somchai Gems");
  await page.getByLabel("Phone or WhatsApp (optional)").fill("+66 81 234 5678");
  await expect(page.getByText(/1,440.*in your books/)).toBeVisible();
  await shot(page, "5-sell", 390, 1500);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Record sale" }).click();
  await expect(page.getByText("Ready for the next customer.")).toBeVisible();
  const sale = await prisma.sale.findFirstOrThrow({ where: { boothId }, include: { customer: true } });
  expect(sale).toMatchObject({ branchId: trader.branchId, total: 1440, amountPaid: 1440, currency: "THB", totalInCurrency: 48000, paymentStatus: "PAID", customer: { name: "Somchai Gems" } });
  expect(await stone(1)).toMatchObject({ status: "SOLD", quantity: 0 });
  expect((await line(1)).status).toBe("SOLD");

  // Next customer: one of a pair, in the shop's own currency, part paid. The same buyer is not saved twice.
  await expect(page.getByText("No stones yet")).toBeVisible();
  await addBySku(page, 3);
  await page.getByLabel("Customer pays in").selectOption("USD");
  await expect(page.getByLabel("Price each in USD")).toHaveValue("300");
  await page.getByLabel("Paid in full now").uncheck();
  await page.getByLabel("Paid now, in USD").fill("100");
  await page.getByLabel("Buyer", { exact: true }).selectOption("new");
  await page.getByLabel("Name or company").fill("somchai gems");
  await page.getByLabel("Phone or WhatsApp (optional)").fill("+66812345678");
  await page.getByRole("button", { name: "Record sale" }).click();
  await expect(page.getByText(/Sold for USD.300/)).toBeVisible();
  expect(await prisma.customer.count({ where: { businessId: trader.id } })).toBe(1);
  expect(await stone(3)).toMatchObject({ status: "AT_BOOTH", quantity: 1 });
  expect((await line(3)).status).toBe("OUT");
  await page.context().close();
});

test("two people cannot sell the same stone", async ({ browser }) => {
  const [a, b] = await Promise.all([signIn(browser, "trader", "OWNER"), signIn(browser, "trader", "SALES")]);
  for (const page of [a, b]) {
    await sellPage(page);
    await addBySku(page, 4);
    await page.getByLabel("Customer pays in").selectOption("USD");
  }
  await a.getByRole("button", { name: "Record sale" }).click();
  await expect(a.getByText("Ready for the next customer.")).toBeVisible();
  await b.getByRole("button", { name: "Record sale" }).click();
  await expect(b.getByRole("alert").filter({ hasText: "no longer at this booth" })).toBeVisible();
  expect(await prisma.saleItem.count({ where: { inventoryItemId: ids[4] } })).toBe(1);
  await Promise.all([a.context().close(), b.context().close()]);
});

test("the booth page adds up, and a voided sale puts the stone back on the table", async ({ browser }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto(`/inventory/booths/${boothId}`, { waitUntil: "networkidle" });
  await expect(page.getByLabel("Sold").getByText(/^THB.48,000/).first()).toBeVisible();
  await expect(page.getByText(/USD.200(\.00)? still to be paid/)).toBeVisible();
  await expect(page.getByText(/USD.2,440(\.00)? altogether in your books/)).toBeVisible();
  await shot(page, "6-booth", 390, 844);
  await shot(page, "6-booth-desktop", 1280, 800);

  const sale = await prisma.sale.findFirstOrThrow({ where: { boothId, items: { some: { inventoryItemId: ids[4] } } } });
  await page.goto(`/sales/${sale.id}`, { waitUntil: "networkidle" });
  await expect(page.getByText("At Bangkok Gems Fair")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /void|delete/i }).first().click();
  await expect.poll(() => prisma.sale.count({ where: { id: sale.id } })).toBe(0);
  expect(await stone(4)).toMatchObject({ status: "AT_BOOTH", quantity: 1 });
  expect((await line(4)).status).toBe("OUT");
  await page.context().close();
});

test("the packing list shows prices only when asked", async ({ browser }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto(`/inventory/booths/${boothId}/list`, { waitUntil: "networkidle" });
  await expect(page.getByRole("row")).toHaveCount(4);
  await expect(page.getByText(/2,400/)).toHaveCount(0);
  await page.getByRole("link", { name: "Show prices" }).click();
  await expect(page.getByText(/2,400/).first()).toBeVisible();
  await shot(page, "7-packing-list", 1280, 800);
  // On A4 paper nothing may stick out to the right.
  await page.setViewportSize({ width: 718, height: 1000 }); // A4 less 1 cm margins
  await page.emulateMedia({ media: "print" });
  expect(await page.evaluate(() => [...document.querySelectorAll("table")].every((t) => t.getBoundingClientRect().right <= window.innerWidth + 1))).toBe(true);
  if (process.env.SHOTS_DIR) await page.pdf({ path: `${process.env.SHOTS_DIR}/packing-list.pdf`, format: "A4", margin: { top: "1cm", right: "1cm", bottom: "1cm", left: "1cm" } });
  await page.context().close();
});

test("counting back in shows what is missing, and the booth closes only when all are back", async ({ browser }) => {
  const page = await signIn(browser, "trader", "OWNER", scale);
  await page.goto(`/inventory/booths/${boothId}`, { waitUntil: "networkidle" });
  await page.getByText("Close this booth").click();
  await expect(page.getByText(/3 stones are still at the booth/)).toBeVisible();
  await page.goto(`/inventory/booths/${boothId}/back`, { waitUntil: "networkidle" });
  for (const n of [2, 3]) {
    await page.locator("#pick-stone").fill(sku(n));
    await page.keyboard.press("Enter");
  }
  await expect(page.getByText("2 of 3")).toBeVisible();
  await shot(page, "8-count-back", 390, 900);
  await page.getByRole("button", { name: "Bring 2 stones back to the shop" }).click();
  await page.waitForURL(new RegExp(`/booths/${boothId}$`));
  expect(await stone(2)).toMatchObject({ status: "IN_STOCK", quantity: 1 });
  expect(await stone(3)).toMatchObject({ status: "IN_STOCK", quantity: 1 });
  expect((await stone(4)).status).toBe("AT_BOOTH");

  await page.goto(`/inventory/booths/${boothId}/back`, { waitUntil: "networkidle" });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Bring 1 stone back to the shop" }).click();
  await page.waitForURL(new RegExp(`/booths/${boothId}$`));
  await expect(page.getByText("Every stone was sold or brought back.")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Close this booth").click();
  await page.getByLabel("Note (optional)").fill("All counted");
  await page.getByRole("button", { name: "Close booth" }).click();
  await expect.poll(async () => (await prisma.booth.findUniqueOrThrow({ where: { id: boothId } })).closedAt).not.toBeNull();
  expect((await prisma.booth.findUniqueOrThrow({ where: { id: boothId } })).notes).toBe("All counted");
  await page.goto(`/inventory/booths/${boothId}/sell`);
  await expect(page).toHaveURL(new RegExp(`/booths/${boothId}$`));
  await expect(page.getByRole("link", { name: "Sell here" })).toHaveCount(0);

  // Voided after the show: the stone goes to the shop, not back to a closed booth.
  const sale = await prisma.sale.findFirstOrThrow({ where: { boothId, items: { some: { inventoryItemId: ids[1] } } } });
  await page.goto(`/sales/${sale.id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /void|delete/i }).first().click();
  await expect.poll(() => prisma.sale.count({ where: { id: sale.id } })).toBe(0);
  expect(await stone(1)).toMatchObject({ status: "IN_STOCK", quantity: 1 });
  expect((await line(1)).status).toBe("RETURNED");
  await page.context().close();
});

test("who may do what: pages and the actions behind the buttons", async ({ browser }) => {
  // A second, open booth with one stone.
  const booth = await prisma.booth.create({ data: { businessId: trader.id, branchId: trader.branchId, name: "Second show", currency: "USD", createdById: trader.staff.OWNER } });
  await prisma.inventoryItem.update({ where: { id: ids[5] }, data: { status: "AT_BOOTH" } });
  await prisma.boothStone.create({ data: { businessId: trader.id, boothId: booth.id, inventoryItemId: ids[5], quantity: 1 } });
  const base = `/inventory/booths/${booth.id}`;
  const blocked = (page: Page) => page.getByText("You don't have access to this page.");

  for (const role of ["CREATIVE", "CRAFTSMAN"]) {
    const page = await signIn(browser, "trader", role);
    for (const path of ["/inventory/booths", base, `${base}/take`, `${base}/back`, `${base}/sell`, `${base}/list`]) {
      await page.goto(path);
      await expect(blocked(page), `${role} ${path}`).toBeVisible();
    }
    await page.context().close();
  }

  // The accountant looks and sells (as on the Sales page) but does not move stones.
  const accountant = await signIn(browser, "trader", "ACCOUNTANT");
  await accountant.goto(base);
  await expect(accountant.getByRole("heading", { name: "Second show" })).toBeVisible();
  await expect(accountant.getByRole("link", { name: "Take stones" })).toHaveCount(0);
  for (const path of [`${base}/take`, `${base}/back`]) {
    await accountant.goto(path);
    await expect(blocked(accountant)).toBeVisible();
  }
  await accountant.context().close();

  // Another business can't even see it exists.
  const stranger = await signIn(browser, "other");
  for (const path of [base, `${base}/take`, `${base}/back`, `${base}/sell`, `${base}/list`]) {
    expect((await stranger.goto(path))!.status(), path).toBe(404);
  }

  // The owner's own requests, sent again with someone else's sign-in.
  const owner = await signIn(browser, "trader");
  const sent: Request[] = [];
  owner.on("request", (r) => r.method() === "POST" && r.headers()["next-action"] && sent.push(r));
  await owner.route("**/*", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await owner.goto(`${base}/back`, { waitUntil: "networkidle" });
  await owner.getByRole("checkbox").check();
  await owner.getByRole("button", { name: "Bring 1 stone back to the shop" }).click();
  await expect(owner.getByText(/Couldn't reach the server/)).toBeVisible();
  await owner.goto(`${base}/sell`, { waitUntil: "networkidle" });
  await owner.getByLabel("Or type a stock number, name or colour").fill(sku(5));
  await owner.keyboard.press("Enter");
  await owner.getByRole("button", { name: "Record sale" }).click();
  await expect(owner.getByText(/look under .Sold. before you record this sale again/)).toBeVisible();
  expect(sent).toHaveLength(2);

  const creative = await signIn(browser, "trader", "CREATIVE");
  for (const [who, page] of [["creative", creative], ["another business", stranger]] as const) {
    for (const request of sent) {
      const headers = { "next-action": request.headers()["next-action"], "content-type": request.headers()["content-type"], accept: "text/x-component", origin: new URL(request.url()).origin };
      const answer = await page.request.post(request.url(), { headers, data: request.postDataBuffer()! });
      expect(await answer.text(), who).not.toMatch(/"ok":true/);
    }
  }
  expect((await stone(5)).status).toBe("AT_BOOTH");
  expect(await prisma.sale.count({ where: { boothId: booth.id } })).toBe(0);

  // The same requests with the owner's own sign-in do work, so the refusals above were real.
  for (const request of sent.reverse()) {
    const headers = { "next-action": request.headers()["next-action"], "content-type": request.headers()["content-type"], accept: "text/x-component", origin: new URL(request.url()).origin };
    await owner.request.post(request.url(), { headers, data: request.postDataBuffer()! });
  }
  expect(await prisma.sale.count({ where: { boothId: booth.id } })).toBe(1);
  await Promise.all([owner, creative, stranger].map((p) => p.context().close()));
});
