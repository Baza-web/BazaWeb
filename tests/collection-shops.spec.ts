import http from "node:http";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { DENIED_TEXT } from "./support/accounts";
import { callAction, recordServerActions } from "./support/gemlab";
import { storefrontApi } from "./support/shopify";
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
/** A collection the store refuses, and how. */
let refused = { handle: "", status: 429 };
let noList = false;
const piece = (id: number, title: string, tags: string[] = []) => ({ id, title, handle: `p-${id}`, body_html: "<p>Made by hand.</p>", product_type: "", tags: [...tags, tag], created_at: "2025-12-01T00:00:00Z", images: [], variants: [{ id: 9000 + id, title: "Default Title", sku: `COLL-${id}`, price: "10000.00", available: true }] });
const collections = () => ({
  "coll-ruby": { title: "Coll Ruby", products: [piece(1, "Ruby 1.10ct")] },
  "coll-gems": { title: "Coll Gemstones", products: [piece(1, "Ruby 1.10ct"), piece(2, "Sapphire 2.20ct"), piece(3, "Ceylon Black Tea Pekoe", ["ceylon tea"])] },
  "coll-ruby-red": { title: "Coll Red", products: [piece(1, "Ruby 1.10ct"), piece(1, "Ruby 1.10ct"), piece(1, "Ruby 1.10ct")] },
  "coll-silver-boutique": { title: "Coll Sterling", products: [piece(4, "Silver Ring"), piece(5, "Silver Chain")] },
  "coll-best-sellers": { title: "Best Sellers", products: [piece(2, "Sapphire 2.20ct")] },
  "coll-spices-tea": { title: "Spices & Tea", products: [piece(3, "Ceylon Black Tea Pekoe", ["ceylon tea"])] },
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url!, "http://store");
  const send = (body: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const all = collections();
  if (url.pathname === "/collections.json") return noList ? send({}, 429) : send({ collections: Object.entries(all).map(([handle, c]) => ({ handle, title: c.title, products_count: c.products.length })) });
  if (await storefrontApi(req, res, { currency: "LKR", collection: (h) => all[h as keyof typeof all], product: () => undefined, refuse: (h) => (h === refused.handle ? refused.status : 0), all: Object.entries(all).map(([handle, c]) => ({ handle, title: c.title })) })) return;
  send({}, 404);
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

test("the shop is opened to buyers here, by who may and after we said so", async ({ browser }) => {
  const set = (data: { storefrontEnabled?: boolean; subdomainEnabled?: boolean }) => prisma.business.update({ where: { id: mine.id }, data });
  const isOpen = async () => (await prisma.business.findUniqueOrThrow({ where: { id: mine.id } })).storefrontEnabled;
  await set({ storefrontEnabled: false });
  const page = await signIn(browser, "mine");
  const calls = recordServerActions(page);
  await page.goto(PAGE);
  await shot(page, "collections-closed", 390, 844);
  await page.getByLabel(/WhatsApp number for buyers/).fill("123");
  await page.getByRole("button", { name: "Open my shop to buyers" }).click();
  await expect(page.getByText("That WhatsApp number doesn't look right.")).toBeVisible();
  expect(await isOpen()).toBe(false);
  await page.getByLabel(/WhatsApp number for buyers/).fill("+94 77 123 4567");
  await page.getByRole("button", { name: "Open my shop to buyers" }).click();
  await expect(page.getByText("Your shop is open to buyers.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open my shop to buyers" })).toHaveCount(0);
  expect(await prisma.business.findUniqueOrThrow({ where: { id: mine.id } })).toMatchObject({ storefrontEnabled: true, whatsappContactNumber: "94771234567" });

  // Not by somebody who sells for the business, and not before the platform owner has let the business in.
  const press = calls.at(-1)!;
  await set({ storefrontEnabled: false });
  for (const role of ["SALES", "MANAGER"]) await callAction(await signIn(browser, "mine", role), press, press.body);
  expect(await isOpen()).toBe(false);
  await set({ subdomainEnabled: false });
  await page.goto(PAGE);
  await expect(page.getByText("Write to us on the Help page")).toBeVisible();
  await callAction(page, press, press.body);
  expect(await isOpen()).toBe(false);
  await set({ subdomainEnabled: true });
  await callAction(page, press, press.body);
  expect(await isOpen()).toBe(true);
});

test("a store that isn't theirs can't be used", async ({ browser }) => {
  const real = tag;
  tag = "somebody-else";
  const page = await signIn(browser, "mine");
  noList = true; // the page with the names is refused as well: they come another way
  await page.goto(`${PAGE}?store=www.coll-example.com`);
  noList = false;
  await page.getByRole("button", { name: "Tick none" }).click();
  await page.getByRole("checkbox", { name: /Coll Ruby/ }).check();
  await page.getByRole("button", { name: "Bring in 1 collection" }).click();
  await expect(page.getByText(/We can't see the tag/)).toBeVisible();
  expect(await prisma.shopifyShelf.count({ where: { businessId: mine.id } })).toBe(0);
  expect((await shops()).length).toBe(1);
  tag = real;
});

test("one press: a shop for each, the small ones first, no tea", async ({ browser }) => {
  refused = { handle: "coll-gems", status: 500 };
  const page = await signIn(browser, "mine");
  await page.goto(PAGE);
  await page.getByLabel("Address of your Shopify shop").fill("www.coll-example.com");
  await page.getByRole("button", { name: "Show my collections" }).click();
  const box = (name: RegExp) => page.getByRole("checkbox", { name });
  await expect(box(/Spices & Tea/)).toBeDisabled();
  await expect(box(/Best Sellers/)).not.toBeChecked();
  await expect(box(/Coll Gemstones/)).toBeChecked();
  // The business has a brand, so the brands are its shops until it says otherwise.
  await expect(page.getByRole("radio", { name: /Your brands/ })).toBeChecked();
  await page.getByRole("radio", { name: /Each collection its own/ }).check();
  await expect(page.getByLabel("Coll Sterling goes into").locator("option:checked")).toHaveText("Coll Silver Boutique");
  await expect(page.getByLabel("Coll Ruby goes into").locator("option:checked")).toHaveText("A shop of its own");
  await page.getByRole("button", { name: "Bring in 4 collections" }).click();
  await expect(page.getByText(/1 didn't work/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("All its pieces are in your shops already.")).toBeVisible();
  expect(await shops()).toEqual([["Coll Ruby", true, ["COLL-1"]], ["Coll Silver Boutique", true, ["COLL-4", "COLL-5"]]]);

  // The one that failed is tried again, on its own.
  // "Busy" isn't a failure: the page waits as long as Shopify asks and goes on by itself.
  refused.status = 429;
  await page.clock.install();
  await page.getByRole("button", { name: "Go on with 1" }).click();
  await expect(page.getByText(/Shopify asks us to wait a minute/)).toBeVisible();
  await shot(page, "collections-waiting", 390, 844);
  refused.handle = "";
  await page.clock.runFor(70_000);
  await expect(page.getByText(/^1 piece now in Coll/)).toHaveCount(2);
  await shot(page, "collections-done", 390, 844);
  expect(await shops()).toEqual([["Coll Gemstones", true, ["COLL-2"]], ["Coll Ruby", true, ["COLL-1"]], ["Coll Silver Boutique", true, ["COLL-4", "COLL-5"]]]);
  expect(await prisma.inventoryItem.count({ where: { businessId: mine.id, name: { contains: "Tea" } } })).toBe(0);

  await page.reload();
  await expect(box(/Coll Ruby/)).toBeDisabled();
  await expect(page.getByText("In Coll Ruby", { exact: true })).toBeVisible();
});

test("the brands are the shops: gems, made for you, and the rest in the main shop", async ({ browser }) => {
  const house = await makeBusiness("house", ["OWNER"], { name: "Coll Main House", currency: "LKR" });
  tag = `gemlog-${house.slug}`;
  await prisma.brand.createMany({ data: ["Gem Boutique", "Silver Boutique", "Coll Dor", "Coll Main House"].map((name) => ({ businessId: house.id, name })) });
  const page = await signIn(browser, "house");
  await page.goto(`${PAGE}?store=www.coll-example.com`);
  const into = (title: string) => page.getByLabel(`${title} goes into`, { exact: true });
  await expect(into("Coll Gemstones").locator("option:checked")).toHaveText("Gem Boutique");
  await expect(into("Coll Ruby").locator("option:checked")).toHaveText("Gem Boutique");
  await expect(into("Coll Sterling").locator("option:checked")).toHaveText("Coll Main House (main shop)");
  // The brand with the business's own name is the main shop, so it isn't there twice.
  await expect(into("Coll Ruby").locator("option")).toHaveText(["Coll Main House (main shop)", "Gem Boutique", "Silver Boutique", "Coll Dor", "A shop of its own"]);
  await page.getByRole("checkbox", { name: /Coll Red/ }).uncheck();
  // The owner decides: this one goes somewhere else.
  await into("Coll Ruby").selectOption({ label: "Coll Dor" });
  await shot(page, "collections-brands", 390, 844);
  await page.getByRole("button", { name: "Bring in 3 collections" }).click();
  await expect(page.getByText("3 collections are in your shops.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("2 pieces now in Coll Main House")).toBeVisible();
  const has = async (brand: string | null) => (await prisma.inventoryItem.findMany({ where: { businessId: house.id, visibility: "PUBLIC", brand: brand ? { is: { name: brand } } : { is: null } }, orderBy: { sku: "asc" } })).map((i) => i.sku);
  expect([await has("Gem Boutique"), await has("Coll Dor"), await has("Silver Boutique"), await has(null)]).toEqual([["COLL-2"], ["COLL-1"], [], ["COLL-4", "COLL-5"]]);
  // A brand without pieces gets no empty shop, and nobody made a new one.
  expect((await prisma.brand.findMany({ where: { businessId: house.id }, orderBy: { name: "asc" } })).map((b) => [b.name, b.marketOn])).toEqual([["Coll Dor", true], ["Coll Main House", false], ["Gem Boutique", true], ["Silver Boutique", false]]);
  await expect(page.getByRole("button", { name: /Go on with/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Next: shop logins" })).toBeVisible();
  await shot(page, "collections-brands-done", 390, 844);
});
