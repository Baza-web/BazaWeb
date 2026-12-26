import http from "node:http";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { DENIED_TEXT } from "./support/accounts";
import { throwaway } from "./support/throwaway";

/**
 * Every collection of a Shopify store as a shop on the marketplace. The store
 * is a small server in this file, so the app under test needs
 * SHOPIFY_STANDIN_URL=http://127.0.0.1:4650. Not together with
 * tests/shopify-shelf.spec.ts, which listens there too.
 */
const prisma = new PrismaClient();
const { makeBusiness, signIn, removeAll, shot } = throwaway("coll", prisma);
const PAGE = "/inventory/marketplace/collections";

let tag = "";
let busy = "";
const piece = (id: number, title: string, tags: string[] = []) => ({ id, title, handle: `p-${id}`, body_html: "<p>Made by hand.</p>", product_type: "", tags: [...tags, tag], created_at: "2025-12-01T00:00:00Z", images: [], variants: [{ id: 9000 + id, title: "Default Title", sku: `COLL-${id}`, price: "10000.00", available: true }] });
const collections = () => ({
  "coll-ruby": { title: "Coll Ruby", products: [piece(1, "Ruby 1.10ct")] },
  "coll-gems": { title: "Coll Gemstones", products: [piece(1, "Ruby 1.10ct"), piece(2, "Sapphire 2.20ct"), piece(3, "Ceylon Black Tea Pekoe", ["ceylon tea"])] },
  "coll-ruby-red": { title: "Coll Red", products: [piece(1, "Ruby 1.10ct"), piece(1, "Ruby 1.10ct"), piece(1, "Ruby 1.10ct")] },
  "coll-silver-boutique": { title: "Coll Sterling", products: [piece(4, "Silver Ring"), piece(5, "Silver Chain")] },
  "coll-best-sellers": { title: "Best Sellers", products: [piece(2, "Sapphire 2.20ct")] },
  "coll-spices-tea": { title: "Spices & Tea", products: [piece(3, "Ceylon Black Tea Pekoe", ["ceylon tea"])] },
});

const server = http.createServer((req, res) => {
  const url = new URL(req.url!, "http://store");
  const send = (body: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const all = collections();
  if (url.pathname === "/cart.js") return send({ currency: "LKR" });
  if (url.pathname === "/collections.json") return send({ collections: Object.entries(all).map(([handle, c]) => ({ handle, title: c.title, products_count: c.products.length })) });
  const [, handle, products] = url.pathname.match(/^\/collections\/([a-z-]+?)(\/products)?\.json$/) ?? [];
  const found = handle && all[handle as keyof typeof all];
  if (!found) return send({}, 404);
  if (handle === busy) return send({}, 500);
  return send(products ? { products: url.searchParams.get("page") === "1" ? found.products : [] } : { collection: { title: found.title } });
});

let mine: Awaited<ReturnType<typeof makeBusiness>>;
const shops = async () => (await prisma.brand.findMany({ where: { businessId: mine.id }, include: { inventoryItems: { select: { sku: true }, orderBy: { sku: "asc" } } }, orderBy: { name: "asc" } })).map((b) => [b.name, b.marketOn, b.inventoryItems.map((i) => i.sku)]);

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  await new Promise<void>((ok, no) => server.once("error", no).listen(4650, "127.0.0.1", ok));
  mine = await makeBusiness("mine", ["OWNER", "SALES", "MANAGER"], { name: "Coll House", currency: "LKR" });
  tag = `gemlog-${mine.slug}`;
  await prisma.brand.create({ data: { businessId: mine.id, name: "Coll Silver Boutique" } });
});
test.afterAll(async () => {
  server.close();
  await removeAll();
  await prisma.$disconnect();
});

test("only who may make brands can open it", async ({ browser }) => {
  for (const role of ["SALES", "MANAGER"]) {
    const page = await signIn(browser, "mine", role);
    await page.goto(PAGE);
    await expect(page.getByText(DENIED_TEXT)).toBeVisible();
  }
});

test("a store that isn't theirs can't be used", async ({ browser }) => {
  const real = tag;
  tag = "somebody-else";
  const page = await signIn(browser, "mine");
  await page.goto(`${PAGE}?store=www.coll-example.com`);
  await page.getByRole("button", { name: "Tick none" }).click();
  await page.getByRole("checkbox", { name: /Coll Ruby/ }).check();
  await page.getByRole("button", { name: "Open 1 shop" }).click();
  await expect(page.getByText(/We can't see the tag/)).toBeVisible();
  expect(await prisma.shopifyShelf.count({ where: { businessId: mine.id } })).toBe(0);
  expect((await shops()).length).toBe(1);
  tag = real;
});

test("one press: a shop for each, the small ones first, no tea", async ({ browser }) => {
  busy = "coll-gems";
  const page = await signIn(browser, "mine");
  await page.goto(PAGE);
  await page.getByLabel("Address of your Shopify shop").fill("www.coll-example.com");
  await page.getByRole("button", { name: "Show my collections" }).click();
  const box = (name: RegExp) => page.getByRole("checkbox", { name });
  await expect(box(/Spices & Tea/)).toBeDisabled();
  await expect(box(/Best Sellers/)).not.toBeChecked();
  await expect(box(/Coll Gemstones/)).toBeChecked();
  await expect(page.getByText("Goes into your shop Coll Silver Boutique")).toBeVisible();
  await shot(page, "collections", 390, 844);
  await page.getByRole("button", { name: "Open 4 shops" }).click();
  await expect(page.getByText(/1 didn't work/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("All its pieces are in your other shops already, so no shop was opened.")).toBeVisible();
  expect(await shops()).toEqual([["Coll Ruby", true, ["COLL-1"]], ["Coll Silver Boutique", true, ["COLL-4", "COLL-5"]]]);

  // The one that failed is tried again, on its own.
  busy = "";
  await page.getByRole("button", { name: "Go on with 1" }).click();
  await expect(page.getByText("Open, with 1 piece", { exact: true })).toHaveCount(2);
  await shot(page, "collections-done", 390, 844);
  expect(await shops()).toEqual([["Coll Gemstones", true, ["COLL-2"]], ["Coll Ruby", true, ["COLL-1"]], ["Coll Silver Boutique", true, ["COLL-4", "COLL-5"]]]);
  expect(await prisma.inventoryItem.count({ where: { businessId: mine.id, name: { contains: "Tea" } } })).toBe(0);

  await page.reload();
  await expect(box(/Coll Ruby/)).toBeDisabled();
  await expect(page.getByText("Open: Coll Ruby")).toBeVisible();
});
