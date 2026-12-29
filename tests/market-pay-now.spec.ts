import http from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { recordServerActions, type RecordedAction } from "./support/gemlab";
import { storefrontApi, type RawProduct } from "./support/shopify";
import { throwaway } from "./support/throwaway";

/**
 * Paying straight away (src/lib/shopifyBuy.ts): a piece of the platform's own
 * shops that follows its Shopify store is bought at that store's checkout, with
 * no order and no account on the marketplace. The store is a small server in
 * this file, so the app under test needs SHOPIFY_STANDIN_URL=http://127.0.0.1:4650
 * besides the marketplace's own settings (tests/marketplace.spec.ts).
 *
 * Only the platform's own business has it (src/lib/houseShops.ts), so this
 * borrows that business and takes everything away again.
 */
const PORT = 4650;
const HOUSE = "default-business";
const prisma = new PrismaClient();
const { makeBusiness, removeAll, shot } = throwaway("paynow", prisma);
const run = Math.random().toString(36).slice(2, 8);
/** Sent from the page itself: only a browser knows the way to the marketplace's address here. */
const replay = (page: Page, action: RecordedAction, body: string) =>
  page.evaluate(async ({ url, id, type, body }) => (await fetch(url, { method: "POST", headers: { "next-action": id, "content-type": type, accept: "text/x-component" }, body })).text(), { url: action.url, id: action.id, type: action.contentType, body });
const market = (baseURL: string | undefined, path: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${path}`;

const METALS = ["Yellow Gold", "Silver", "Rose Gold", "Rhodium"];
const store = { ringSold: false, carts: [] as { lines: { merchandiseId: string; quantity: number; attributes: { key: string; value: string }[] }[]; attributes: { key: string; value: string }[]; note: string }[] };
const raw = (id: number, handle: string, title: string, variants: RawProduct["variants"]): RawProduct => ({ id, title, handle, body_html: "", product_type: "", tags: [], created_at: "2026-12-01T00:00:00Z", images: [], variants });
const products = (): RawProduct[] => [
  raw(700, `pay-necklace-${run}`, "Pay Name Necklace", METALS.map((title, i) => ({ id: 7001 + i, title, sku: "", price: "24000.00", available: true }))),
  raw(800, `pay-ring-${run}`, "Pay Halo Ring", [{ id: 8001, title: "Default Title", sku: "", price: "36000.00", available: !store.ringSold }]),
  raw(900, `pay-other-${run}`, "Somebody else's stone", [{ id: 9001, title: "Default Title", sku: "", price: "50000.00", available: true }]),
];
const server = http.createServer(async (req, res) => {
  if (req.url?.startsWith("/cart/c/")) return res.writeHead(200, { "content-type": "text/html" }).end("<h1>Stand-in checkout</h1>");
  const cart = (input: unknown) => {
    store.carts.push(input as (typeof store.carts)[number]);
    return { cart: { checkoutUrl: `http://127.0.0.1:${PORT}/cart/c/c${store.carts.length}?key=k`, totalQuantity: 1 }, userErrors: [] };
  };
  if (await storefrontApi(req, res, { currency: "LKR", collection: () => undefined, product: (h) => products().find((p) => p.handle === h), cart })) return;
  res.writeHead(404).end();
});

let ids: { brand: string; shelf: string; necklace: string; ring: string; plain: string; other: string };
let houseName: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await removeAll();
  await new Promise<void>((ok, no) => server.once("error", no).listen(PORT, "127.0.0.1", ok));
  const house = await prisma.business.findUniqueOrThrow({ where: { id: HOUSE }, select: { name: true, branches: { take: 1, select: { id: true } } } });
  houseName = house.name;
  const branchId = house.branches[0].id;
  const brand = await prisma.brand.create({ data: { businessId: HOUSE, name: `Silver ${run}`, marketName: "Silver Boutique", marketOn: true, marketSlug: `paynow-${run}` } });
  const piece = (sku: string, name: string, over: object) => prisma.inventoryItem.create({ data: { businessId: HOUSE, branchId, brandId: brand.id, sku: `PN-${sku}-${run}`, name: `${name} ${run}`, category: "NECKLACE", costPrice: 1, sellingPrice: 24000, visibility: "PUBLIC", ...over } });
  const necklace = await piece("N", "Pay Name Necklace", { choiceNames: METALS, choicePrices: METALS.map(() => 24000) });
  const ring = await piece("R", "Pay Halo Ring", { category: "RING", sellingPrice: 36000 });
  const plain = await piece("P", "Pay Plain Chain", {});
  const shelf = await prisma.shopifyShelf.create({ data: { businessId: HOUSE, brandId: brand.id, store: "standin.example", collection: `pay-${run}`, collectionTitle: "Pay now", currency: "LKR", branchId, checkedAt: new Date() } });
  await prisma.shopifyStone.create({ data: { businessId: HOUSE, shelfId: shelf.id, productId: "700", variantId: "700", handle: `pay-necklace-${run}`, itemId: necklace.id, seen: {} } });
  await prisma.shopifyStone.create({ data: { businessId: HOUSE, shelfId: shelf.id, productId: "800", variantId: "8001", handle: `pay-ring-${run}`, itemId: ring.id, seen: {} } });

  // Another seller whose pieces follow a Shopify store of their own.
  const seller = await makeBusiness("seller", ["OWNER"], { name: "Paynow Other Gems", currency: "LKR" });
  await prisma.business.update({ where: { id: seller.id }, data: { storefrontEnabled: true, marketStatus: "APPROVED" } });
  const other = await prisma.inventoryItem.create({ data: { businessId: seller.id, branchId: seller.branchId, sku: `PN-O-${run}`, name: `Pay Other Stone ${run}`, category: "LOOSE_STONE", costPrice: 1, sellingPrice: 50000, visibility: "PUBLIC" } });
  const theirs = await prisma.shopifyShelf.create({ data: { businessId: seller.id, store: "other.example", collection: `pay-${run}`, collectionTitle: "Theirs", currency: "LKR", branchId: seller.branchId, checkedAt: new Date() } });
  await prisma.shopifyStone.create({ data: { businessId: seller.id, shelfId: theirs.id, productId: "900", variantId: "9001", handle: `pay-other-${run}`, itemId: other.id, seen: {} } });
  ids = { brand: brand.id, shelf: shelf.id, necklace: necklace.id, ring: ring.id, plain: plain.id, other: other.id };
});

test.afterAll(async () => {
  await new Promise((done) => server.close(done));
  if (ids) {
    const mine = [ids.necklace, ids.ring, ids.plain];
    const orders = await prisma.marketOrder.findMany({ where: { itemId: { in: [...mine, ids.other] } }, select: { id: true, buyerId: true } });
    await prisma.marketOrderNote.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
    await prisma.marketOrder.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
    await prisma.marketBuyer.deleteMany({ where: { id: { in: orders.map((o) => o.buyerId) } } });
    await prisma.shopifyShelf.delete({ where: { id: ids.shelf } });
    await prisma.inventoryItem.deleteMany({ where: { id: { in: mine } } });
    await prisma.brand.delete({ where: { id: ids.brand } });
  }
  await removeAll();
  await prisma.$disconnect();
});

test("Buy it leads to the store's checkout with the colour, the name and its design, and nothing is ordered here", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/listing/${ids.necklace}`));
  await expect(page.getByText(`Buy it and you pay at ${houseName}'s checkout. With an offer, the shop answers first.`)).toBeVisible();
  await expect(page.getByText("You pay nothing now.")).toHaveCount(0);

  await page.goto(market(baseURL, `/buy/${ids.necklace}?choice=${encodeURIComponent("Rose Gold")}&lettering=Amina&design=4`));
  await expect(page.getByRole("heading", { name: "Buy this piece", level: 1 })).toBeVisible();
  await expect(page.getByText(`You pay now at ${houseName}'s own checkout.`)).toBeVisible();
  // No address, no account: the store's checkout asks for what it needs.
  for (const label of ["Address, town and postcode", "WhatsApp number", "Email", "Choose a password"]) await expect(page.getByLabel(label)).toHaveCount(0);
  await expect(page.getByLabel("Ring size")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "nothing sticks out on a phone").toBe(true);
  const pay = page.getByRole("button", { name: /^Pay now/ });
  expect((await pay.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(page, "pay-now-phone", 390, 844);
  await expect(page.getByRole("heading", { name: "Before you pay" })).toBeVisible();

  await pay.click();
  await page.waitForURL(`http://127.0.0.1:${PORT}/cart/c/**`);
  await expect(page.getByRole("heading", { name: "Stand-in checkout" })).toBeVisible();
  const cart = store.carts.at(-1)!;
  expect(cart.lines).toEqual([{ merchandiseId: "gid://shopify/ProductVariant/7003", quantity: 1, attributes: [{ key: "Personalisation", value: "Amina" }, { key: "Name design", value: "Design 4" }] }]);
  expect(cart.attributes).toEqual([{ key: "Bought through", value: "GemLog Marketplace" }, { key: "Marketplace shop", value: "Silver Boutique" }, { key: "Marketplace code", value: `PN-N-${run}` }]);
  expect(cart.note).toBe(`GemLog Marketplace: Silver Boutique, PN-N-${run}`);
  expect(await prisma.marketOrder.count({ where: { itemId: ids.necklace } })).toBe(0);
});

test("a ring asks for the size, a made-up size is refused, and a ring sold in the store is taken off", async ({ page, baseURL }) => {
  const calls = recordServerActions(page);
  await page.goto(market(baseURL, `/buy/${ids.ring}`), { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: /^Pay now, LKR/ })).toBeVisible();
  await page.getByLabel("Ring size").selectOption({ label: "US 7 · 17.3 mm" });
  await page.getByRole("button", { name: /^Pay now/ }).click();
  await page.waitForURL(`http://127.0.0.1:${PORT}/cart/c/**`);
  expect(store.carts.at(-1)!.lines).toEqual([{ merchandiseId: "gid://shopify/ProductVariant/8001", quantity: 1, attributes: [{ key: "Ring size", value: "US 7 (17.3 mm inside)" }] }]);
  const sent = calls.at(-1)!;

  await page.goto(market(baseURL, `/buy/${ids.ring}`), { waitUntil: "networkidle" });
  const made = store.carts.length;
  const wrong = sent.body.replace(/(name="[^"]*ringSize"\r\n\r\n)7\r\n/, "$199\r\n");
  expect(wrong, "the replayed call really sends another size").not.toBe(sent.body);
  expect(await replay(page, sent, wrong)).toContain("Choose your ring size, or say that you are not sure.");
  // Somebody else's piece can't be sent to its own store's checkout this way: the money would pass the marketplace by.
  expect(await replay(page, sent, sent.body.split(ids.ring).join(ids.other))).toContain("can't be paid for here any more");
  expect(store.carts).toHaveLength(made);

  await page.getByLabel("Ring size").selectOption({ label: "I'm not sure: ask me first" });
  store.ringSold = true;
  await page.getByRole("button", { name: /^Pay now/ }).click();
  await expect(page.locator('form p[role="alert"]')).toHaveText("Sorry, this piece has just been sold. It is off the marketplace now.");
  expect(store.carts).toHaveLength(made);
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: ids.ring } })).visibility).toBe("SHOP");
});

test("an offer, a piece that isn't in the store, and another seller's piece are ordered from the shop as before", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/buy/${ids.necklace}?offer=1`));
  await expect(page.getByRole("heading", { name: "Make an offer", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Address, town and postcode")).toBeVisible();

  for (const id of [ids.plain, ids.other]) {
    await page.goto(market(baseURL, `/buy/${id}`));
    await expect(page.getByRole("heading", { name: "Order this piece", level: 1 })).toBeVisible();
    await expect(page.getByLabel("Address, town and postcode")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pay now/ })).toHaveCount(0);
  }
  await page.goto(market(baseURL, `/listing/${ids.other}`));
  await expect(page.getByText("You pay nothing now. The shop answers first.")).toBeVisible();
});
