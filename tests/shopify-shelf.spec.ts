import http from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { DENIED_TEXT } from "./support/accounts";
import { storefrontApi } from "./support/shopify";
import { throwaway } from "./support/throwaway";

/**
 * A Shopify collection on the marketplace, from connecting it to a stone sold
 * there. The store is a small server in this file, so the app under test needs
 * SHOPIFY_STANDIN_URL=http://127.0.0.1:4650 besides the marketplace's own
 * settings (tests/marketplace.spec.ts).
 */
const PORT = 4650;
const prisma = new PrismaClient();
const { makeBusiness, signIn, removeAll, shot } = throwaway("shelf", prisma);
const PAGE = "/inventory/marketplace/shopify";

type Stone = { id: number; name: string; price: string; available: boolean; tags: string[]; body: string };
const shop = { stones: [] as Stone[], currency: "LKR", closed: false, down: false };
const stone = (id: number, over: Partial<Stone> = {}): Stone => ({ id, name: `Shelf Sapphire ${id} 1.${id}0ct - (UH)`, price: `${id}00000.00`, available: true, tags: ["ceylon"], body: `<p>A stone number ${id}.</p><p>STONE: Blue Sapphire<br>WEIGHT: 1.${id}0 Carats<br>COLOR: Royal Blue<br>TREATMENT: None (Unheated)<br>ORIGIN: Ceylon</p>`, ...over });
/** A second collection: a ring in three metals, and one of the gemstones as well. */
const METALS = [["Silver", "20000.00"], ["Rose Gold", "24000.00"], ["Rhodium", "26000.00"]];
const soldOut = new Set<string>();
const metals = () => METALS.map(([title, price], i) => ({ id: 7001 + i, title, sku: "", price, available: !soldOut.has(title) }));
const ring = () => ({ id: 700, title: "Shelf Halo Ring", handle: "shelf-ring", body_html: "<p>Material: 925 sterling silver, made here<br>Stones: cubic zirconia (CZ)</p>", product_type: "Rings", tags: [`gemlog-${mine.slug}`], created_at: "2025-12-02T00:00:00Z", images: [], variants: metals() });
const find = (id: number) => shop.stones.find((s) => s.id === id)!;

const rawStone = (s: Stone) => ({ id: s.id, title: s.name, handle: `stone-${s.id}`, body_html: s.body, product_type: "", tags: s.tags, created_at: "2025-12-01T00:00:00Z", images: [], variants: [{ id: 9000 + s.id, title: "Default Title", sku: `SHELF-${s.id}`, price: s.price, available: s.available }] });

const COLLECTIONS: Record<string, () => { title: string; products: ReturnType<typeof rawStone>[] }> = {
  gems: () => ({ title: "Gemstones", products: shop.stones.map(rawStone) }),
  rings: () => ({ title: "Rings", products: [ring(), rawStone(find(1))] }),
};
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url!, "http://store");
  const send = (body: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (shop.closed) return res.writeHead(302, { location: "/password" }).end();
  if (shop.down) return send({}, 503);
  if (url.pathname === "/collections.json") return send({ collections: [{ handle: "rings", title: "Rings" }, { handle: "gems", title: "Gemstones" }] });
  const all = () => [...shop.stones.map(rawStone), ring()];
  if (await storefrontApi(req, res, { currency: shop.currency, perPage: 4, collection: (h) => COLLECTIONS[h]?.(), product: (h) => all().find((p) => p.handle === h) })) return;
  send({}, 404);
});

let mine: Awaited<ReturnType<typeof makeBusiness>>;
let other: Awaited<ReturnType<typeof makeBusiness>>;
const market = (baseURL: string | undefined, path: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${path}`;
const items = async (id = mine.id) => new Map((await prisma.inventoryItem.findMany({ where: { businessId: id } })).map((i) => [i.sku, i]));

/** Presses the button; if the app's own timer is at it in the same second, once more. */
async function check(page: Page) {
  for (let i = 0; i < 5; i++) {
    await page.goto(PAGE);
    await page.getByRole("button", { name: "Check now" }).click();
    await page.waitForURL(/message=|error=/);
    if (!/being checked/.test(decodeURIComponent(page.url()))) return;
    await page.waitForTimeout(1000);
  }
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await removeAll();
  await new Promise<void>((ok, no) => server.once("error", no).listen(PORT, "127.0.0.1", ok));
  mine = await makeBusiness("mine", ["OWNER", "SALES"], { name: "Shelf Gems", currency: "LKR" });
  other = await makeBusiness("other", ["OWNER"], { name: "Shelf Other", currency: "LKR" });
  shop.stones = Array.from({ length: 6 }, (_, i) => stone(i + 1));
  find(6).available = false;
  find(5).body = find(5).body.replace("1.50 Carats", "15.0 Carats");
  // In stock here before, under the same code.
  await prisma.inventoryItem.create({ data: { businessId: mine.id, branchId: mine.branchId, sku: "SHELF-2", name: "My own name", category: "LOOSE_STONE", costPrice: 4321, sellingPrice: 1, caratWeight: 7, notes: "in the red box" } });
  await prisma.inventoryItem.create({ data: { businessId: other.id, branchId: other.branchId, sku: "SHELF-1", name: "Another shop's stone", category: "LOOSE_STONE", costPrice: 1, sellingPrice: 77 } });
});
test.afterAll(async () => {
  server.close();
  await removeAll();
  await prisma.$disconnect();
});

const connectWith = async (page: Page) => {
  await page.goto(PAGE);
  await page.getByLabel("Address of your Shopify shop").fill("https://www.shelf-example.com/");
  await page.getByRole("button", { name: "Find my collections" }).click();
  await expect(page.getByLabel(/Which collection/)).toHaveValue("gems");
  await page.getByRole("button", { name: "Show me what comes in" }).click();
};

test("a salesperson can't open it, and a wrong address is explained", async ({ browser }) => {
  const sales = await signIn(browser, "mine", "SALES");
  await sales.goto(PAGE);
  await expect(sales.getByText(DENIED_TEXT)).toBeVisible();
  const owner = await signIn(browser, "mine");
  for (const bad of ["http://127.0.0.1:5432", "localhost", "db.internal"]) {
    await owner.goto(`${PAGE}?store=${encodeURIComponent(bad)}`);
    await expect(owner.getByText("Write the address of the shop")).toBeVisible();
  }
});

test("a look first changes nothing, and somebody else's shop can't be used", async ({ browser }) => {
  const page = await signIn(browser, "mine");
  await connectWith(page);
  await expect(page.getByText("5 pieces go on the marketplace")).toBeVisible();
  await expect(page.getByText(/^1 of them is in your stock already/)).toBeVisible();
  await expect(page.getByText("1 is sold out in Shopify and stays off")).toBeVisible();
  await expect(page.getByText("The name says 1.5 ct, the text says 15 ct")).toBeVisible();
  await shot(page, "shopify-look");
  await page.getByRole("button", { name: "Put 5 on the marketplace" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "We can't see the tag" })).toBeVisible();
  expect((await items()).size).toBe(1);
  expect(await prisma.shopifyShelf.count({ where: { businessId: mine.id } })).toBe(0);
});

test("connected: the stones are on the marketplace, joined not doubled", async ({ browser, baseURL }) => {
  find(3).tags.push(`gemlog-${mine.slug}`);
  const page = await signIn(browser, "mine");
  await connectWith(page);
  await page.getByRole("button", { name: "Put 5 on the marketplace" }).click();
  await page.waitForURL(/message=/);
  await expect(page.getByText("Up to date: 5 added.")).toBeVisible();
  const now = await items();
  expect(now.size).toBe(5);
  const joined = now.get("SHELF-2")!;
  expect(joined).toMatchObject({ name: "Shelf Sapphire 2 1.20ct", sellingPrice: 200000, visibility: "PUBLIC", costPrice: 4321, notes: "in the red box", caratWeight: 7 });
  expect(now.get("SHELF-1")).toMatchObject({ caratWeight: 1.1, color: "Royal Blue", treatment: "Unheated", origin: "Ceylon (Sri Lanka)", category: "LOOSE_STONE", costPrice: 0 });
  expect(now.get("SHELF-5")!.caratWeight).toBeNull();
  expect((await items(other.id)).get("SHELF-1")).toMatchObject({ name: "Another shop's stone", sellingPrice: 77, visibility: "SHOP" });
  await page.goto(market(baseURL, "/?q=shelf+sapphire"));
  await expect(page.locator("article")).toHaveCount(5);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(PAGE);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a change in Shopify changes it here; what is only ours stays", async ({ browser }) => {
  Object.assign(find(1), { price: "150000.00", name: "Shelf Sapphire One, renamed 1.10ct - (UH)" });
  shop.stones.push(stone(7));
  await prisma.inventoryItem.updateMany({ where: { businessId: mine.id, sku: "SHELF-1" }, data: { costPrice: 90000 } });
  await prisma.inventoryItem.updateMany({ where: { businessId: mine.id, sku: "SHELF-3" }, data: { visibility: "SHOP" } });
  const page = await signIn(browser, "mine");
  await check(page);
  const now = await items();
  expect(now.get("SHELF-1")).toMatchObject({ sellingPrice: 150000, name: "Shelf Sapphire One, renamed 1.10ct", costPrice: 90000 });
  expect(now.get("SHELF-3")!.visibility).toBe("SHOP"); // hidden by the shop itself
  expect(now.get("SHELF-7")!.visibility).toBe("PUBLIC");
  await page.goto(`/inventory/${now.get("SHELF-1")!.id}`);
  await expect(page.getByText("This piece follows Shopify")).toBeVisible();
});

test("sold in Shopify: a buyer can't order it any more, not even a minute later", async ({ browser, baseURL }) => {
  const id = (await items()).get("SHELF-4")!.id;
  const buyer = await (await browser.newContext()).newPage();
  await buyer.goto(market(baseURL, `/buy/${id}`));
  await expect(buyer.getByRole("heading", { level: 1 })).toBeVisible();
  find(4).available = false; // sold there while this page was open
  const fill = async (name: string, value: string) => { const box = buyer.locator(`[name="${name}"]`); if (await box.count()) await box.first().fill(value); };
  await fill("name", "Shelf Buyer");
  await fill("phone", "+94771234567");
  await fill("country", "Sri Lanka");
  await fill("address", "1 Test Street, Colombo");
  await fill("email", `shelf-buyer-${mine.slug}@example.com`);
  await fill("password", `Sb!${crypto.randomUUID()}`);
  await buyer.locator('main button[type="submit"]').last().click();
  await expect(buyer.getByText("this piece has just been sold")).toBeVisible();
  expect(await prisma.marketOrder.count({ where: { itemId: id } })).toBe(0);
  await buyer.goto(market(baseURL, `/listing/${id}`));
  await expect(buyer.getByText("Shelf Sapphire 4")).toHaveCount(0);
  const page = await signIn(browser, "mine");
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { name: "Sold out in Shopify (1)" })).toBeVisible();
  find(4).available = true;
  await check(page);
  expect((await items()).get("SHELF-4")!.visibility).toBe("PUBLIC");
});

test("a stone sold here stays away, and the owner is told that Shopify still offers it", async ({ browser }) => {
  await prisma.inventoryItem.updateMany({ where: { businessId: mine.id, sku: "SHELF-7" }, data: { status: "SOLD" } });
  find(7).price = "1.00";
  const page = await signIn(browser, "mine");
  await check(page);
  expect((await items()).get("SHELF-7")).toMatchObject({ status: "SOLD", sellingPrice: 700000 });
  await expect(page.getByRole("heading", { name: "Sold here, still for sale in Shopify (1)" })).toBeVisible();
  await shot(page, "shopify-connected");
});

test("a closed or broken store, or another currency, changes nothing", async ({ browser }) => {
  const page = await signIn(browser, "mine");
  const before = JSON.stringify([...(await items())]);
  find(1).price = "5.00";
  for (const [set, words] of [[{ closed: true }, "closed with a password"], [{ down: true }, "answered with an error"], [{ currency: "USD" }, "shows prices in USD"]] as const) {
    Object.assign(shop, set);
    await check(page);
    await expect(page.getByRole("alert").filter({ hasText: words })).toBeVisible();
    await expect(page.getByText("Needs a look")).toBeVisible();
    Object.assign(shop, { closed: false, down: false, currency: "LKR" });
  }
  expect(JSON.stringify([...(await items())])).toBe(before);
  find(1).price = "150000.00";
});

test("nearly everything gone at once: kept until the owner says it is right", async ({ browser }) => {
  for (let id = 11; id <= 30; id++) shop.stones.push(stone(id, { name: `Shelf Many ${id} 1.00ct`, body: "" }));
  const page = await signIn(browser, "mine");
  await check(page);
  const shown = () => prisma.inventoryItem.count({ where: { businessId: mine.id, visibility: "PUBLIC", status: "IN_STOCK" } });
  expect(await shown()).toBe(24);
  for (const s of shop.stones) if (s.id > 10) s.available = false;
  await check(page);
  expect(await shown()).toBe(24);
  await expect(page.getByText("20 pieces are gone from this collection at once.")).toBeVisible();
  expect(await prisma.notification.count({ where: { businessId: mine.id, title: "Shopify: please check" } })).toBe(1);
  await shot(page, "shopify-held");
  await page.getByRole("button", { name: "That's right, take them off" }).click();
  await page.waitForURL(/message=/);
  expect(await shown()).toBe(4);
});

test("a second collection for a brand: a ring in three metals is one piece, and the buyer chooses", async ({ browser, baseURL }) => {
  const brand = await prisma.brand.create({ data: { businessId: mine.id, name: "Shelf Silver" } });
  const theirs = await prisma.brand.create({ data: { businessId: other.id, name: "Not Yours" } });
  const page = await signIn(browser, "mine");
  await page.goto(PAGE);
  await page.getByRole("link", { name: "Bring in another collection" }).click();
  await page.getByLabel("Address of your Shopify shop").fill("www.shelf-example.com");
  await page.getByRole("button", { name: "Find my collections" }).click();
  await page.getByLabel(/Which collection/).selectOption("rings");
  await page.getByRole("button", { name: "Show me what comes in" }).click();
  await expect(page.getByText("1 piece goes on the marketplace")).toBeVisible();
  await expect(page.getByText(/^1 is shown already through Gemstones/)).toBeVisible();
  const select = page.getByLabel("Which brand are these pieces?");
  await expect(select.locator("option")).toHaveText(["No brand", "Shelf Silver"]);
  await shot(page, "shopify-second");
  // Another business's brand, sent by hand.
  await select.evaluate((el, id) => { (el as HTMLSelectElement).add(new Option("x", id)); (el as HTMLSelectElement).value = id; }, theirs.id);
  await page.getByRole("button", { name: "Put 1 on the marketplace" }).click();
  await expect(page.getByText("Choose the brand again.").first()).toBeVisible();
  expect(await prisma.shopifyShelf.count({ where: { businessId: mine.id } })).toBe(1);
  await select.selectOption({ label: "Shelf Silver" });
  await page.getByRole("button", { name: "Put 1 on the marketplace" }).click();
  await page.waitForURL(/message=/);
  const now = await items();
  expect(now.get("SH-700")).toMatchObject({ name: "Shelf Halo Ring", brandId: brand.id, sellingPrice: 20000, choiceNames: ["Silver", "Rose Gold", "Rhodium"], choicePrices: [20000, 24000, 26000], metalType: "925 sterling silver", category: "RING" });
  expect(now.get("SHELF-1")!.brandId).toBeNull(); // it stays with the gemstones
  await page.goto(PAGE);
  await expect(page.getByText("Shelf Silver · 1 on the marketplace")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(page, "shopify-collections");

  const id = now.get("SH-700")!.id;
  const buyer = await (await browser.newContext()).newPage();
  await buyer.goto(market(baseURL, `/listing/${id}`));
  await expect(buyer.getByText(/^From LKR/).first()).toBeVisible();
  await expect(buyer.getByText("Choose from")).toBeVisible();
  await expect(buyer.locator("main dl").getByText("Not stated")).toHaveCount(0); // nobody heats cubic zirconia
  await shot(buyer, "choice-listing");
  await buyer.goto(market(baseURL, `/buy/${id}`));
  soldOut.add("Rhodium"); // while the page was open
  for (const [box, value] of [["name", "Shelf Buyer"], ["phone", "+94771234567"], ["country", "Sri Lanka"], ["address", "1 Test Street, Colombo"], ["email", `shelf-ring-${mine.slug}@example.com`], ["password", `Sb!${crypto.randomUUID()}`]]) await buyer.locator(`[name="${box}"]`).first().fill(value);
  const send = () => buyer.getByRole("button", { name: "Place order" }).click();
  await buyer.getByLabel("Which one would you like?").selectOption("Rhodium");
  await send();
  await expect(buyer.getByRole("alert").filter({ hasText: "Rhodium has just sold out" })).toBeVisible();
  expect(await prisma.marketOrder.count({ where: { itemId: id } })).toBe(0);
  await buyer.getByLabel("Which one would you like?").selectOption("Rose Gold");
  await shot(buyer, "choice-order");
  await send();
  await buyer.waitForURL(/my-orders\//);
  expect(await prisma.marketOrder.findFirstOrThrow({ where: { itemId: id } })).toMatchObject({ itemName: "Shelf Halo Ring, Rose Gold", amount: 24000, askingPrice: 24000, currency: "LKR", isOffer: false });

  // A ring that is made in several metals isn't gone with one order. It came in with one of each.
  expect(now.get("SH-700")!.quantity).toBe(3);
  expect(now.get("SHELF-1")!.quantity).toBe(1);
  const again = async (promised: boolean) => {
    await prisma.marketOrder.updateMany({ where: { itemId: id }, data: { status: promised ? "ACCEPTED" : "ASKED" } });
    await prisma.inventoryItem.update({ where: { id }, data: { quantity: 1, status: "RESERVED" } });
    await page.goto(`${PAGE}?shelf=${(await prisma.shopifyShelf.findFirstOrThrow({ where: { businessId: mine.id, collection: "rings" } })).id}`);
    await page.getByRole("button", { name: "Check now" }).click();
    await page.waitForURL(/message=/);
    return prisma.inventoryItem.findUniqueOrThrow({ where: { id }, select: { quantity: true, status: true } });
  };
  expect(await again(true), "kept for a buyer as the only one").toEqual({ quantity: 2, status: "IN_STOCK" }); // Rhodium is sold out
  expect(await again(false), "set aside by hand").toEqual({ quantity: 2, status: "RESERVED" });
  await prisma.inventoryItem.update({ where: { id }, data: { status: "IN_STOCK" } });
});

test("another business can't touch these collections by their number", async ({ browser }) => {
  const shelf = await prisma.shopifyShelf.findFirstOrThrow({ where: { businessId: mine.id, collection: "rings" } });
  const page = await signIn(browser, "other");
  await page.goto(`${PAGE}?shelf=${shelf.id}`);
  await expect(page.getByLabel("Address of your Shopify shop")).toBeVisible();
  await expect(page.getByText("Shelf Silver")).toHaveCount(0);
  // Their own page, with the other shop's number put into its form.
  await prisma.shopifyShelf.create({ data: { businessId: other.id, store: "www.shelf-example.com", collection: "gems", collectionTitle: "Theirs", currency: "LKR", branchId: other.branchId, active: false } });
  await page.goto(PAGE);
  await page.getByText("Disconnect Shopify").click();
  const own = (await prisma.shopifyShelf.findFirstOrThrow({ where: { businessId: other.id } })).id;
  let swapped = false;
  await page.route("**/*", async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1");
    if (route.request().method() !== "POST" || !body?.includes(own)) return route.continue();
    swapped = true;
    return route.continue({ postData: Buffer.from(body.replaceAll(own, shelf.id), "latin1") });
  });
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect.poll(() => swapped).toBe(true);
  await page.waitForTimeout(1500);
  expect(await prisma.shopifyShelf.count({ where: { id: shelf.id } })).toBe(1);
  expect((await items()).get("SH-700")!.visibility).toBe("PUBLIC");
});

test("a piece in two collections can be moved to the other one", async ({ browser }) => {
  const shelves = async () => new Map((await prisma.shopifyShelf.findMany({ where: { businessId: mine.id } })).map((s) => [s.collection, s.id]));
  const page = await signIn(browser, "mine");
  await page.goto(`${PAGE}?shelf=${(await shelves()).get("rings")}`);
  await page.getByText("Disconnect Shopify").click();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await page.waitForURL(/message=/);
  expect((await items()).get("SHELF-1")!.visibility).toBe("PUBLIC"); // only that collection's pieces leave
  expect((await items()).get("SH-700")!.visibility).toBe("SHOP");
  const brand = await prisma.brand.findFirstOrThrow({ where: { businessId: mine.id } });
  await page.goto(`${PAGE}?new=1&brand=${brand.id}&store=www.shelf-example.com&collection=rings`);
  await expect(page.getByLabel("Which brand are these pieces?")).toHaveValue(brand.id);
  await page.getByLabel(/^Move the 1 from Gemstones/).check();
  await page.getByRole("button", { name: "Put 1 on the marketplace" }).click();
  await page.waitForURL(/message=/);
  const now = await items();
  expect(now.get("SHELF-1")).toMatchObject({ brandId: brand.id, visibility: "PUBLIC", costPrice: 90000 });
  expect((await prisma.shopifyStone.findFirstOrThrow({ where: { itemId: now.get("SHELF-1")!.id } })).shelfId).toBe((await shelves()).get("rings"));
  await page.goto(`${PAGE}?shelf=${(await shelves()).get("gems")}`);
  await page.getByRole("button", { name: "Check now" }).click();
  await page.waitForURL(/message=/);
  expect((await items()).get("SHELF-1")!.brandId).toBe(brand.id); // the first one doesn't take it back
  await page.goto(`${PAGE}?shelf=${(await shelves()).get("rings")}`);
  await page.getByText("Disconnect Shopify").click();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await page.waitForURL(/message=/);
});

test("disconnected: off the marketplace, still in stock, and the joined one is as it was", async ({ browser, baseURL }) => {
  const page = await signIn(browser, "mine");
  await page.goto(PAGE);
  await page.getByText("Disconnect Shopify").click();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await page.waitForURL(/message=/);
  const now = await items();
  expect(now.size).toBe(27); // with the ring
  expect(now.get("SHELF-2")).toMatchObject({ name: "My own name", sellingPrice: 1, visibility: "SHOP", costPrice: 4321, notes: "in the red box" });
  expect([...now.values()].filter((i) => i.visibility !== "SHOP" && i.status !== "SOLD")).toHaveLength(0);
  await page.goto(market(baseURL, "/?q=shelf+sapphire"));
  await expect(page.locator("article")).toHaveCount(0);
});
