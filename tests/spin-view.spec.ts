import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { callAction, recordServerActions, testDb, type RecordedAction } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * The view buyers can turn: made on the seller's device from their own video,
 * called "360" only when it is one whole turn and the seller says so.
 *
 * Needs ffmpeg, which draws the videos. REAL_TURN=<a video of a whole turn>
 * uses that one for the first test.
 */
const db = testDb();
const t = throwaway("spin", db);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spin-"));
const files = new Set<string>();
const BLOCKED = ["MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as const;
let shop: Awaited<ReturnType<typeof t.makeBusiness>>;
let whole: Awaited<ReturnType<typeof t.makeBusiness>>;
let other: Awaited<ReturnType<typeof t.makeBusiness>>;
let seller: Page;
let saving: RecordedAction;
let whole360: string;
let moving: string;

test.describe.configure({ mode: "serial" });

const scale = process.env.SHOTS_DIR ? 2 : 1;
const picture = async (page: Page, name: string) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), name).toBe(true);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` });
};
/** A round stone whose light and shape go round with it. */
const video = (name: string, degrees: number, seconds: number) => {
  const to = path.join(dir, `${name}.webm`);
  const a = `(atan2(Y-90,X-120)-${(degrees * Math.PI) / 180}*T/${seconds})`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=white:s=240x180:r=15:d=${seconds},geq=lum='if(lt(hypot(X-120,Y-90),75),120+50*cos(${a})+30*cos(2*${a}+1),235)':cb=128:cr=128`, "-c:v", "libvpx", "-b:v", "1M", to]);
  return to;
};
/** The marketplace's own address: GEMFLOW_HOME_HOST=gemlog.localhost, TENANT_SUBDOMAIN_SUFFIX=.localhost. */
const market = (baseURL: string | undefined, to: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${to}`;
const served = (page: Page) => page.context().route("**/uploads/inventory/**", (route) => route.fulfill({ path: path.join(__dirname, "../public", new URL(route.request().url()).pathname) }));
const chooseVideo = (page: Page, file: string) => page.locator('input[type="file"][accept^="video"]').setInputFiles(file);
const view = (page: Page) => page.getByRole("slider", { name: /^Turn / });
const makeItem = (b: typeof shop, key: string, more = {}) =>
  db.inventoryItem.create({ data: { businessId: b.id, branchId: b.branchId, sku: `SP-${t.run}-${key}`, name: `Spin ${key} ${t.run}`, category: "LOOSE_STONE", gemstoneType: "Sapphire", caratWeight: 1.2, treatment: "Heated", costPrice: 10, sellingPrice: 100, visibility: "PUBLIC", images: ["/market/share.jpg"], ...more } });

test.beforeAll(async ({ browser }) => {
  await t.removeAll();
  shop = await t.makeBusiness("shop", ["OWNER"], { name: `Spin Shop ${t.run}`, currency: "USD" });
  whole = await t.makeBusiness("whole", ["OWNER", ...BLOCKED], { name: `Spin Whole ${t.run}`, currency: "USD" });
  other = await t.makeBusiness("other", ["OWNER"], { name: `Spin Other ${t.run}`, currency: "USD" });
  await db.business.update({ where: { id: shop.id }, data: { tools: ["shop"], plan: "FREE", grantedFree: false, marketStatus: "APPROVED", storefrontEnabled: true } });
  await db.business.updateMany({ where: { id: { in: [whole.id, other.id] } }, data: { marketStatus: "APPROVED", storefrontEnabled: true } });
  seller = await t.signIn(browser, "shop", "OWNER", scale);
  await seller.setViewportSize({ width: 390, height: 844 });
  await served(seller);
});

test.afterAll(async () => {
  for (const i of await db.inventoryItem.findMany({ where: { businessId: { in: [shop.id, whole.id, other.id] } }, select: { images: true, spinFiles: true } })) for (const f of [...i.images, ...i.spinFiles]) if (/^\/uploads\/inventory\/[\w-]+\.\w+$/.test(f)) files.add(f);
  await t.removeAll();
  for (const f of files) fs.rmSync(path.join(__dirname, "../public", f), { force: true });
  fs.rmSync(dir, { recursive: true, force: true });
  await db.$disconnect();
});

async function newPiece(name: string) {
  await seller.goto("/my-shop/new", { waitUntil: "networkidle" });
  await seller.getByLabel("Which stone").fill("Sapphire");
  await seller.getByLabel("Weight in carats").fill("2.35");
  await seller.getByLabel("Treatment").first().fill("Heated").catch(() => seller.getByLabel("Treatment").first().selectOption({ label: "Heated" }));
  await seller.getByLabel("Name buyers see").fill(name);
  await seller.locator('[name="sellingPrice"]').fill("900");
  await seller.locator('input[type="file"][accept^="image"]').setInputFiles(path.join(__dirname, "../public/market/share.jpg"));
  await expect(seller.getByRole("button", { name: "Take out photo 1" })).toBeVisible();
}
const piece = (name: string) => db.inventoryItem.findFirstOrThrow({ where: { businessId: shop.id, name } });

test("one whole turn, looked at by the seller, is a 360 view", async () => {
  test.setTimeout(90_000);
  await newPiece(`Whole turn ${t.run}`);
  await chooseVideo(seller, process.env.REAL_TURN ?? video("whole", 360, 6));
  await expect(seller.getByLabel("Your video")).toBeVisible();
  await seller.getByLabel("Your video").scrollIntoViewIfNeeded();
  await seller.getByLabel("Closer").fill("1.4");
  await picture(seller, "spin-1-chosen");
  await seller.getByRole("button", { name: "Make the view" }).click();
  await expect(seller.getByText("Taking the pictures.")).toBeVisible();
  await expect(view(seller)).toBeAttached({ timeout: 60_000 });
  // Nobody looked yet, so it isn't called that yet.
  await expect(seller.getByText("Moving view", { exact: true })).toBeVisible();
  await seller.getByRole("group", { name: "Does it go all the way round" }).getByText("Yes").click();
  await expect(seller.getByText("360 view", { exact: true })).toBeVisible();
  await view(seller).evaluate((el) => el.parentElement!.scrollIntoView({ block: "center" }));
  await picture(seller, "spin-2-made");
  await seller.getByRole("button", { name: "Put it in my shop" }).click();
  await seller.waitForURL(/done=added/);

  const saved = await piece(`Whole turn ${t.run}`);
  whole360 = saved.id;
  expect(saved.spinFull).toBe(true);
  expect(saved.spinFiles).toHaveLength(5);
  for (const f of saved.spinFiles) {
    const on = path.join(__dirname, "../public", f);
    expect(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", on]).toString().trim()).toBe("640,5760");
    expect(fs.statSync(on).size).toBeLessThan(900_000);
  }
});

test("half a turn is never called 360, and nobody is asked", async () => {
  await newPiece(`Half turn ${t.run}`);
  await chooseVideo(seller, video("half", 180, 6));
  await seller.getByRole("button", { name: "Make the view" }).click();
  await expect(seller.getByText("This isn't one whole turn")).toBeVisible({ timeout: 60_000 });
  await expect(seller.getByText("Does it go all the way round")).toHaveCount(0);
  await seller.getByRole("button", { name: "Put it in my shop" }).click();
  await seller.waitForURL(/done=added/);
  const saved = await piece(`Half turn ${t.run}`);
  moving = saved.id;
  expect(saved).toMatchObject({ spinFull: false });
  expect(saved.spinFiles).toHaveLength(5);
});

test("a video that can't be used is said so, and nothing typed is lost", async () => {
  await newPiece(`Short ${t.run}`);
  await chooseVideo(seller, video("short", 360, 1));
  await seller.getByRole("button", { name: "Make the view" }).click();
  await expect(seller.getByText("This video is too short.")).toBeVisible();
  const notOne = path.join(dir, "broken.mp4");
  fs.writeFileSync(notOne, "not a video");
  await chooseVideo(seller, notOne);
  await expect(seller.getByText("This video can't be opened here.")).toBeVisible();
  await expect(seller.getByLabel("Name buyers see")).toHaveValue(`Short ${t.run}`);
});

test("buyers turn it with the mouse, the keys or not at all", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: scale });
  const page = await context.newPage();
  await served(page);
  const { spinFiles } = await db.inventoryItem.findUniqueOrThrow({ where: { id: whole360 } });
  const fetched: string[] = [];
  page.on("request", (r) => spinFiles.some((f) => r.url().endsWith(f)) && fetched.push(r.url()));
  await page.goto(market(baseURL, `/listing/${whole360}`), { waitUntil: "networkidle" });
  expect(fetched).toHaveLength(0); // only when somebody wants it
  await page.getByRole("button", { name: "360 view", exact: true }).click();
  await expect(page.getByText("From the seller's own video")).toBeVisible();
  const at = async () => Number(await view(page).inputValue());
  const first = await at();
  await expect.poll(at).not.toBe(first); // turns by itself
  await page.getByRole("button", { name: "Stop turning" }).click();
  await view(page).focus();
  const before = await at();
  await page.keyboard.press(before < 44 ? "ArrowRight" : "ArrowLeft");
  expect(await at()).toBe(before < 44 ? before + 1 : before - 1);
  const box = (await view(page).locator("..").boundingBox())!;
  const held = await at();
  await page.mouse.move(box.x + 100, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 200, { steps: 5 });
  await page.mouse.up();
  expect(await at()).not.toBe(held);
  await picture(page, "spin-3-buyer");
  await page.setViewportSize({ width: 390, height: 844 });
  await picture(page, "spin-4-buyer-phone");
  await context.close();

  const calm = await browser.newContext({ reducedMotion: "reduce" });
  const still = await calm.newPage();
  await served(still);
  await still.goto(market(baseURL, `/listing/${moving}`), { waitUntil: "networkidle" });
  await still.getByRole("button", { name: "Moving view", exact: true }).click();
  await expect(still.getByRole("button", { name: "Turn by itself" })).toBeVisible();
  await expect(view(still).locator("..")).toContainText("Moving view");
  await expect(view(still).locator("..")).not.toContainText("360");
  await expect(still.getByRole("button", { name: "Show the Moving view" })).toBeVisible();
  const v = await view(still).inputValue();
  await still.waitForTimeout(600);
  expect(await view(still).inputValue()).toBe(v);

  // In the list only the whole turn has the mark.
  await still.goto(market(baseURL, `/shops/${shop.slug}`), { waitUntil: "networkidle" });
  await expect(still.getByRole("article").filter({ hasText: `Whole turn ${t.run}` })).toContainText("360");
  await expect(still.getByRole("article").filter({ hasText: `Half turn ${t.run}` })).not.toContainText("360");
  await calm.close();
});

test("changing the piece keeps the view, and it can be taken out", async () => {
  const before = (await piece(`Whole turn ${t.run}`)).spinFiles;
  before.forEach((f) => files.add(f));
  await seller.goto(`/my-shop/${whole360}`, { waitUntil: "networkidle" });
  await expect(view(seller)).toBeAttached();
  await seller.getByRole("button", { name: "Save changes" }).click();
  await seller.waitForURL((u) => !u.pathname.endsWith(whole360) || u.search !== "");
  expect(await piece(`Whole turn ${t.run}`)).toMatchObject({ spinFiles: before, spinFull: true });
  await seller.goto(`/my-shop/${whole360}`, { waitUntil: "networkidle" });
  await seller.getByRole("button", { name: "Take it out" }).click();
  await seller.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(async () => (await piece(`Whole turn ${t.run}`)).spinFiles).toEqual([]);
  expect((await piece(`Whole turn ${t.run}`)).spinFull).toBe(false);
});

test("a business with the full system adds it too", async ({ browser }) => {
  const item = await makeItem(whole, "erp");
  const page = await t.signIn(browser, "whole", "OWNER", scale);
  await served(page);
  await page.goto(`/listing-help/${item.id}`, { waitUntil: "networkidle" });
  await chooseVideo(page, video("erp", 360, 5));
  await page.getByRole("button", { name: "Make the view" }).click();
  await page.getByRole("group", { name: "Does it go all the way round" }).getByText("Yes").click({ timeout: 60_000 });
  await view(page).evaluate((el) => el.parentElement!.scrollIntoView({ block: "center" }));
  await picture(page, "spin-5-erp");
  await page.getByRole("button", { name: "Save the view" }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
  const after = await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } });
  expect(after.spinFull).toBe(true);
  expect(after.spinFiles).toHaveLength(5);

  await page.goto(`/listing-help/${item.id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Take it out" }).click();
  const calls = recordServerActions(page);
  await page.getByRole("button", { name: "Save the view" }).click();
  await expect.poll(async () => (await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).spinFiles).toEqual([]);
  saving = calls[0];
  await db.inventoryItem.update({ where: { id: item.id }, data: { spinFiles: after.spinFiles, spinFull: true } });
});

test("nobody else can change it", async ({ browser }) => {
  const now = () => db.inventoryItem.findFirstOrThrow({ where: { businessId: whole.id }, select: { spinFiles: true, spinFull: true } });
  const before = await now();
  expect(before.spinFiles).toHaveLength(5);
  for (const role of BLOCKED) {
    const them = await t.signIn(browser, "whole", role);
    await callAction(them, saving, saving.body);
    expect(await now(), role).toEqual(before);
    await them.context().close();
  }
  await callAction(await t.signIn(browser, "other", "OWNER"), saving, saving.body);
  expect(await now()).toEqual(before);
  // The same request does work for the owner, and takes pictures only in the shape the view needs.
  const owner = await t.signIn(browser, "whole", "OWNER");
  await callAction(owner, saving, saving.body.replace(/(name="[^"]*spin"\r?\n\r?\n)none/, "$1new"));
  expect(await now()).toEqual(before);
  await callAction(owner, saving, saving.body);
  expect(await now()).toEqual({ spinFiles: [], spinFull: false });
});
