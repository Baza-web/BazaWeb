import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { DENIED_TEXT } from "./support/accounts";
import { callAction, recordServerActions, testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * Pieces from Shopify made ready many at a time: a white first photo and a
 * turning view, from the photo and the video they have in the store. The store
 * is a small server in this file (SHOPIFY_STANDIN_URL=http://127.0.0.1:4650).
 *
 * Needs ffmpeg. READY_MEDIA=<folder with 1.jpg, 1.webm, 2.jpg …> uses real ones.
 */
const db = testDb();
const t = throwaway("ready", db);
const { shot } = t;
const PAGE = "/listing-help/many";
const dir = process.env.READY_MEDIA ?? fs.mkdtempSync(path.join(os.tmpdir(), "ready-"));
const asked: string[] = [];
const CDN = "https://cdn.shopify.com";
/** 1 and 2 have a video, 3 has none, 4 is a ring in another shop. */
const NAMES = ["", "Blue Sapphire 2.10ct", "Pink Sapphire 1.40ct", "Spinel 1.01ct", "Halo Ring"];
const photo = (n: number, k = 1) => `${CDN}/s/files/${n}-${k}.jpg`;
const row = (n: number) => ({ id: n, title: NAMES[n], handle: `r-${n}`, body_html: "<p>Lovely.</p>", product_type: n === 4 ? "Rings" : "", tags: [], created_at: "2025-12-01T00:00:00Z", images: [{ src: photo(n) }, { src: photo(n, 2) }], variants: [{ id: 9000 + n, title: "Default Title", sku: `READY-${n}`, price: `${9 - n}00.00`, available: true }] });

const server = http.createServer((req, res) => {
  const url = new URL(req.url!, "http://store");
  asked.push(url.pathname);
  const send = (body: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const file = (name: string, type: string) => res.writeHead(200, { "content-type": type }).end(fs.readFileSync(path.join(dir, name)));
  if (url.pathname === "/cart.js") return send({ currency: "USD" });
  const c = url.pathname.match(/^\/collections\/(gems|rings)(\/products)?\.json$/);
  if (c) return send(c[2] ? { products: url.searchParams.get("page") !== "1" ? [] : c[1] === "gems" ? [row(1), row(2), row(3)] : [row(4)] } : { collection: { title: c[1] } });
  const p = url.pathname.match(/^\/products\/r-(\d)\.js$/);
  if (p) return send({ media: [{ media_type: "image" }, ...(Number(p[1]) < 3 ? [{ media_type: "video", sources: [{ url: `${CDN}/videos/${p[1]}.m3u8`, mime_type: "application/x-mpegURL", width: 700, height: 1080 }, { url: `${CDN}/videos/${p[1]}.webm`, mime_type: "video/mp4", width: 700, height: 1080 }] }] : [])], variants: [{ id: 9000 + Number(p[1]), available: true }] });
  const img = url.pathname.match(/^\/s\/files\/(\d)-\d\.jpg$/);
  if (img) return img[1] === "3" ? send("<html>", 200) : file(`${img[1] === "4" ? 1 : img[1]}.jpg`, "image/jpeg");
  const v = url.pathname.match(/^\/videos\/(\d)\.webm$/);
  return v ? file(`${v[1]}.webm`, "video/webm") : send({}, 404);
});

let mine: Awaited<ReturnType<typeof t.makeBusiness>>;
let other: Awaited<ReturnType<typeof t.makeBusiness>>;
let shelf: string;
let ids: Record<string, string>;
const item = (n: number) => db.inventoryItem.findUniqueOrThrow({ where: { id: ids[`READY-${n}`] } });
/** The store's own pictures, and the files kept while testing, for the browser. */
const pictures = async (page: Page) => {
  await page.context().route(`${CDN}/**`, (r) => r.fulfill({ path: path.join(dir, `${/files\/([12])/.exec(r.request().url())?.[1] ?? 1}.jpg`) }));
  await page.context().route("**/uploads/inventory/**", (r) => r.fulfill({ path: path.join(__dirname, "../public", new URL(r.request().url()).pathname) }));
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await t.removeAll();
  if (!process.env.READY_MEDIA) {
    const ff = (args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", ...args]);
    for (const [n, cb, cr] of [[1, 200, 100], [2, 130, 190]]) {
      // A stone with facets on grey paper; in the video its light and shape go round once.
      const oval = "hypot((X-300)/200,(Y-300)/150)";
      ff([`color=white:s=600x600,geq=lum='if(lt(${oval},1),90+60*gt(sin(8*atan2(Y-300,X-300)),0)+40*lt(${oval},0.5),225)':cb='if(lt(${oval},1),${cb},128)':cr='if(lt(${oval},1),${cr},128)'`, "-frames:v", "1", path.join(dir, `${n}.jpg`)]);
      const a = "(atan2(Y-160,X-90)-2*PI*T/3)";
      ff([`color=white:s=180x320:r=15:d=3,geq=lum='if(lt(hypot(X-90,Y-160),60),120+50*cos(${a})+30*cos(2*${a}+1),235)':cb=128:cr=128`, "-c:v", "libvpx", "-b:v", "1M", path.join(dir, `${n}.webm`)]);
    }
  }
  await new Promise<void>((ok, no) => server.once("error", no).listen(4650, "127.0.0.1", ok));
  mine = await t.makeBusiness("mine", ["OWNER", "SALES", "MANAGER"], { name: "Ready House", currency: "USD" });
  other = await t.makeBusiness("other", ["OWNER"], { name: "Ready Other", currency: "USD" });
  const [gems, rings] = await Promise.all(["Gems", "Rings"].map((name) => db.brand.create({ data: { businessId: mine.id, name: `Ready ${name}`, marketOn: true } })));
  shelf = (await db.shopifyShelf.create({ data: { businessId: mine.id, branchId: mine.branchId, brandId: gems.id, store: "www.ready-example.com", collection: "gems", collectionTitle: "Gems", currency: "USD" } })).id;
  await db.shopifyShelf.create({ data: { businessId: mine.id, branchId: mine.branchId, brandId: rings.id, store: "www.ready-example.com", collection: "rings", collectionTitle: "Rings", currency: "USD" } });
  await db.staff.update({ where: { id: mine.staff.MANAGER }, data: { role: "SHOPKEEPER", shopBrandId: rings.id } });
});
test.afterAll(async () => {
  server.close();
  for (const i of await db.inventoryItem.findMany({ where: { businessId: mine.id }, select: { ownCover: true, spinFiles: true } })) for (const f of [i.ownCover, ...i.spinFiles]) if (f && /^\/uploads\/inventory\/[\w-]+\.\w+$/.test(f)) fs.rmSync(path.join(__dirname, "../public", f), { force: true });
  await t.removeAll();
  await db.$disconnect();
});

/** What the app's own timer does. */
async function check(page: Page) {
  for (const id of (await db.shopifyShelf.findMany({ where: { businessId: mine.id } })).map((s) => s.id)) {
    await page.goto(`/inventory/marketplace/shopify?shelf=${id}`);
    await page.getByRole("button", { name: "Check now" }).click();
    await page.waitForURL(/message=|error=/);
  }
}

test("the pieces come from Shopify, the loose stones first", async ({ browser }) => {
  const page = await t.signIn(browser, "mine");
  await pictures(page);
  await page.goto(PAGE);
  await expect(page.getByText("There are no pieces from Shopify on the marketplace yet.")).toBeVisible();
  await check(page);
  ids = Object.fromEntries((await db.inventoryItem.findMany({ where: { businessId: mine.id } })).map((i) => [i.sku, i.id]));
  expect(Object.keys(ids).sort()).toEqual(["READY-1", "READY-2", "READY-3", "READY-4"]);
  await page.goto("/inventory/marketplace");
  await page.getByRole("link", { name: /White photos and 360 views/ }).click();
  await expect(page.getByRole("listitem").filter({ has: page.getByRole("checkbox") })).toContainText([NAMES[1], NAMES[2], NAMES[3], NAMES[4]]);
  await expect(page.getByRole("button", { name: "Make these 4 ready" })).toBeEnabled();
  await shot(page, "many-start", 390, 844);
});

test("made one after the other, looked at, and only then on the piece", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await t.signIn(browser, "mine");
  await pictures(page);
  await page.goto(PAGE, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Tick none" }).click();
  for (const n of [1, 2, 3]) await page.getByRole("checkbox", { name: new RegExp(NAMES[n]) }).check();
  const began = Date.now();
  await page.getByRole("button", { name: "Make these 3 ready" }).click();
  await expect(page.getByRole("status")).toContainText("Piece 1 of 3");
  await expect(page.getByRole("article", { name: NAMES[3] })).toBeVisible({ timeout: 200_000 });
  console.log(`3 pieces in ${Math.round((Date.now() - began) / 1000)} s`);

  const [one, two, three] = [1, 2, 3].map((n) => page.getByRole("article", { name: NAMES[n] }));
  await expect(three.getByText("Shopify didn't send this photo.")).toBeVisible();
  await expect(three.getByText("It has no video in Shopify.")).toBeVisible();
  await expect(three.getByRole("button", { name: "Save" })).toHaveCount(0);
  for (const card of [one, two]) await expect(card.getByAltText("The new first photo")).toBeVisible();
  expect((await item(1)).ownCover).toBeNull(); // nothing yet

  await expect(one.getByText("Buyers see “Moving view”.")).toBeVisible(); // until somebody has looked
  if (await one.getByText("Yes", { exact: true }).count()) await one.getByText("Yes", { exact: true }).click();
  await shot(page, "many-look", 1280, 900);
  await shot(page, "many-look-phone", 390, 844);
  await one.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("(1 saved)")).toBeVisible();
  await two.getByRole("checkbox", { name: "Use this photo first" }).uncheck();
  await two.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("(2 saved)")).toBeVisible();

  const [a, b] = [await item(1), await item(2)];
  expect(a.ownCover).toMatch(/^\/uploads\/inventory\/.+\.jpg$/);
  expect(a.images).toEqual([a.ownCover, photo(1), photo(1, 2)]);
  expect(a.spinFiles).toHaveLength(5);
  if (!process.env.READY_MEDIA) expect(a.spinFull).toBe(true);
  expect([b.ownCover, b.images[0], b.spinFiles.length, b.spinFull]).toEqual([null, photo(2), 5, false]);
  expect(asked.some((p) => p.endsWith(".m3u8"))).toBe(false);
  await page.reload();
  await expect(page.getByRole("checkbox", { name: new RegExp(NAMES[1]) })).toHaveCount(0); // it is ready
});

test("the white photo stays first when Shopify is checked again, and can be taken out", async ({ browser }) => {
  const page = await t.signIn(browser, "mine");
  await pictures(page);
  await check(page);
  const a = await item(1);
  expect(a.images).toEqual([a.ownCover, photo(1), photo(1, 2)]);
  await page.goto(`/listing-help/${a.id}`);
  await expect(page.getByRole("img", { name: "The first photo" })).toBeVisible();
  await shot(page, "many-one-piece", 390, 844);
  await page.getByRole("region", { name: "First photo" }).getByRole("button", { name: "Take it out" }).click();
  await expect(page.getByRole("img", { name: "The first photo" })).toHaveCount(0);
  expect((await item(1)).images).toEqual([photo(1), photo(1, 2)]);
  await check(page);
  expect((await item(1)).images).toEqual([photo(1), photo(1, 2)]);
});

test("one piece: its video comes from Shopify, or the seller hears that there is none", async ({ browser }) => {
  const page = await t.signIn(browser, "mine");
  await pictures(page);
  await page.goto(`/listing-help/${ids["READY-3"]}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the video from Shopify" }).click();
  await expect(page.getByText("This piece has no video in your Shopify shop")).toBeVisible();
  await db.inventoryItem.update({ where: { id: ids["READY-2"] }, data: { spinFiles: [] } });
  await page.goto(`/listing-help/${ids["READY-2"]}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the video from Shopify" }).click();
  await expect(page.getByRole("button", { name: "Make the view" })).toBeVisible();
});

test("only who runs the shop, and only its own pieces", async ({ browser }) => {
  const media = (id: string) => `/api/listing-help/${id}/shop-media?photo=0`;
  const get = async (page: Page, url: string) => (await page.request.get(url)).status();
  const owner = await t.signIn(browser, "mine");
  expect(await get(owner, media(ids["READY-1"]))).toBe(200);
  for (const wrong of ["photo=99", "photo=", "photo=-1", "photo=1.5", "x"]) expect(await get(owner, `/api/listing-help/${ids["READY-1"]}/shop-media?${wrong}`), wrong).toBe(400);
  expect(await get(owner, `/api/listing-help/${ids["READY-1"]}/shop-media?photo=7`)).toBe(404);
  // A page instead of a photo is not passed on.
  expect(await get(owner, media(ids["READY-3"]))).toBe(404);

  const sales = await t.signIn(browser, "mine", "SALES");
  await sales.goto(PAGE);
  await expect(sales.getByText(DENIED_TEXT)).toBeVisible();
  expect(await get(sales, media(ids["READY-1"]))).toBe(403);
  const them = await t.signIn(browser, "other");
  expect(await get(them, media(ids["READY-1"]))).toBe(404);
  const nobody = await (await browser.newContext()).newPage();
  expect(await get(nobody, media(ids["READY-1"]))).toBe(401);

  // Somebody who runs the ring shop: their ring, and not the stones.
  const keeper = await t.signIn(browser, "mine", "MANAGER");
  await pictures(keeper);
  await keeper.goto(PAGE);
  await expect(keeper.getByRole("checkbox")).toHaveCount(1);
  await expect(keeper.getByText(NAMES[4])).toBeVisible();
  expect(await get(keeper, media(ids["READY-4"]))).toBe(200);
  expect(await get(keeper, media(ids["READY-1"]))).toBe(404);

  // Saving by the id of somebody else's piece, or with a page as the photo.
  await owner.goto(`/listing-help/${ids["READY-2"]}`, { waitUntil: "networkidle" });
  await owner.evaluate(() => 0);
  const actions = recordServerActions(owner);
  await db.inventoryItem.update({ where: { id: ids["READY-2"] }, data: { ownCover: "/x.jpg", images: ["/x.jpg", photo(2)] } });
  await owner.reload({ waitUntil: "networkidle" });
  await owner.getByRole("region", { name: "First photo" }).getByRole("button", { name: "Take it out" }).click();
  await expect.poll(async () => (await item(2)).ownCover).toBeNull();
  const saving = actions.at(-1)!;
  const body = String(saving.body);
  const before = await item(2);
  for (const page of [sales, them, keeper, nobody]) await callAction(page, saving, body).catch(() => {});
  expect(await item(2)).toEqual(before);
  await db.shopifyShelf.update({ where: { id: shelf }, data: { active: false } });
  expect(await get(owner, media(ids["READY-1"]))).toBe(404); // it doesn't follow the store any more
});
