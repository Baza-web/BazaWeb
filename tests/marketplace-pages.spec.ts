import { test, expect, type Browser } from "@playwright/test";
import { PrismaClient, type Prisma } from "@prisma/client";
import { throwaway } from "./support/throwaway";

/**
 * The marketplace as a buyer uses it: search, filters, one piece, one shop,
 * pieces kept aside. And what must never be reachable through any of them: a private,
 * trade or sold piece, a shop that is switched off, a hidden price.
 *
 * Needs TENANT_SUBDOMAIN_SUFFIX=.localhost and GEMFLOW_HOME_HOST=gemlog.localhost.
 */
const prisma = new PrismaClient();
const { run, makeBusiness, signIn, removeAll } = throwaway("mpg", prisma);
const HIDDEN_PRICE = 73456789;
const NOTE = `private-note-${run}`;
const word = `Zircon${run}`; // only these pieces carry it, so other stock in the database doesn't matter
const id: Record<string, string> = {};
let shop: Awaited<ReturnType<typeof makeBusiness>>;
let off: Awaited<ReturnType<typeof makeBusiness>>;

test.describe.configure({ mode: "serial" });

const at = (baseURL: string | undefined, path: string, host = "gemlog") => `http://${host}.localhost:${new URL(baseURL!).port}${path}`;
const stranger = async (browser: Browser, viewport = { width: 1280, height: 800 }) => (await browser.newContext({ viewport })).newPage();

test.beforeAll(async () => {
  await removeAll();
  shop = await makeBusiness("open", ["OWNER"], { name: `Open Shop ${run}` });
  off = await makeBusiness("off", ["OWNER"], { name: `Closed Shop ${run}` });
  await prisma.business.update({ where: { id: off.id }, data: { storefrontEnabled: false } });
  const add = async (key: string, business: typeof shop, data: Partial<Prisma.InventoryItemUncheckedCreateInput>) => {
    const item = await prisma.inventoryItem.create({
      data: { businessId: business.id, branchId: business.branchId, sku: `MPG-${run}-${key}`, name: `${word} ${key}`, category: "LOOSE_STONE", costPrice: 91234567, sellingPrice: 100000, visibility: "PUBLIC", notes: NOTE, ...data },
    });
    id[key] = item.id;
  };
  await add("cheap", shop, { sellingPrice: 100000, caratWeight: 1, color: "Royal blue", treatment: "Unheated", origin: "Sri Lanka", onlineDescription: `Told by the shop ${run}` });
  await add("dear", shop, { sellingPrice: 900000, caratWeight: 3, category: "RING" });
  await add("asked", shop, { sellingPrice: HIDDEN_PRICE, publicShowPrice: false, caratWeight: 2, color: "Teal", treatment: "Heated" });
  await add("private", shop, { visibility: "SHOP" });
  await add("trade", shop, { visibility: "TRADE" });
  await add("sold", shop, { status: "SOLD", quantity: 0 });
  await add("closed", off, {});
});

test.afterAll(async () => {
  await removeAll();
  await prisma.$disconnect();
});

test("search, category, price range and order", async ({ browser, baseURL }) => {
  const page = await stranger(browser);
  const names = async (query: string) => {
    await page.goto(at(baseURL, `/?q=${word}${query}`), { waitUntil: "networkidle" });
    return (await page.locator("article h3").allTextContents()).map((n) => n.replace(`${word} `, ""));
  };
  expect((await names("")).sort()).toEqual(["asked", "cheap", "dear"]);
  expect(await names("&sort=price-low")).toEqual(["cheap", "dear", "asked"]);
  expect(await names("&sort=price-high"), "a hidden price is last, not first").toEqual(["dear", "cheap", "asked"]);
  expect(await names("&sort=carat")).toEqual(["dear", "asked", "cheap"]);
  expect(await names("&category=rings")).toEqual(["dear"]);
  expect(await names("%20lanka")).toEqual(["cheap"]);
  expect(await names("&certified=1")).toEqual([]);
  await expect(page.getByText("No pieces match that yet.")).toBeVisible();
  expect(await names(`%25&min=1&max=1e11`), "a wildcard is only a character").toEqual([]);
  // No range finds a piece whose price is on request.
  expect((await names("&min=1")).sort()).toEqual(["cheap", "dear"]);
  // Costs, notes and hidden prices can't be searched for.
  await page.goto(at(baseURL, `/?q=${NOTE}`));
  await expect(page.locator("article")).toHaveCount(0);

  // By hand, the way a buyer does it.
  await page.goto(at(baseURL, "/"), { waitUntil: "networkidle" });
  await page.getByRole("searchbox").fill(word);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Results for “${word}”`);
  await page.getByText("Filter and sort").click();
  await page.getByLabel("Sort by").selectOption("price-high");
  await page.getByLabel(/^Lowest price/).fill("1");
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByRole("list", { name: "Filters in use" }).getByRole("link", { name: /^From/ }).click();
  await expect(page.locator("article")).toHaveCount(3);
  await page.context().close();
});

test("the colour chart, weight and treatment, and a label that says what is missing", async ({ browser, baseURL }) => {
  const page = await stranger(browser, { width: 390, height: 844 });
  const names = async (query: string) => {
    await page.goto(at(baseURL, `/?q=${word}${query}`), { waitUntil: "networkidle" });
    return (await page.locator("article h3").allTextContents()).map((n) => n.replace(`${word} `, ""));
  };
  expect(await names("&colour=blue-deep"), "the colour itself first, then its neighbour").toEqual(["cheap", "asked"]);
  expect(await names("&colour=red")).toEqual([]);
  expect(await names("&weight=3-5")).toEqual(["dear"]);
  expect(await names("&untreated=1")).toEqual(["cheap"]);

  // A loose stone always shows the four things buyers ask; a gap is written, never left out.
  await names("");
  const label = page.locator("article", { hasText: `${word} asked` });
  for (const text of ["Heated", "2 ct", "Origin not stated", "No report shown"]) await expect(label.getByText(text, { exact: true })).toBeVisible();

  // By hand: a filter, then a tap on the front page's chart, which opens at the chosen colour.
  await page.getByText("Filter and sort").click();
  await page.getByLabel("Only stated as not treated").check();
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await page.goto(at(baseURL, "/"), { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /^Deep blue,/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Deep blue and its neighbours");
  await expect(page.getByRole("link", { name: /^Deep blue,/ })).toBeInViewport();
  await page.context().close();
});

test("a piece opens with its details, seller and WhatsApp button", async ({ browser, baseURL }) => {
  const page = await stranger(browser);
  await page.goto(at(baseURL, `/?q=${word}`), { waitUntil: "networkidle" });
  await page.getByRole("link", { name: new RegExp(`${word} cheap`) }).click();
  await page.waitForURL(`**/listing/${id.cheap}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${word} cheap`);
  await expect(page.getByText(`Told by the shop ${run}`)).toBeVisible();
  await expect(page.getByText("Only 1 available")).toBeVisible();
  const chat = page.getByRole("link", { name: "Message the seller on WhatsApp" });
  await expect(chat).toHaveAttribute("href", /^https:\/\/wa\.me\/66800000000\?text=/);
  expect(await page.content()).not.toContain(NOTE);
  expect(await page.content()).not.toContain("91234567");
  expect(await page.locator("a a").count()).toBe(0);

  await page.getByRole("link", { name: "View shop" }).click();
  await page.waitForURL(`**/shops/${shop.slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Open Shop ${run}`);
  await expect(page.locator("article")).toHaveCount(3);
  await page.context().close();
});

test("private, trade, sold and closed-shop pieces are not found, and a hidden price is nowhere in the page", async ({ browser, baseURL }) => {
  const page = await stranger(browser);
  for (const key of ["private", "trade", "sold", "closed"]) {
    const response = await page.goto(at(baseURL, `/listing/${id[key]}`));
    expect(response!.status(), key).toBe(404);
    expect(await page.content(), key).not.toContain(`${word} ${key}`);
  }
  expect((await page.goto(at(baseURL, `/shops/${off.slug}`)))!.status()).toBe(404);
  for (const path of [`/listing/${id.asked}`, `/?q=${word}&sort=price-high`, `/shops/${shop.slug}`]) {
    await page.goto(at(baseURL, path), { waitUntil: "networkidle" });
    await expect(page.getByText("Price on request").first()).toBeVisible();
    const html = await page.content();
    expect(html, path).not.toContain(String(HIDDEN_PRICE));
    expect(html, path).not.toContain("73,456,789");
  }
  await page.context().close();
});

test("these pages exist on the marketplace's address only, whatever a visitor claims", async ({ request, baseURL }) => {
  // Node doesn't look up *.localhost by itself, so the address goes in the Host header.
  const get = async (host: string, path: string, headers = {}) => (await request.get(new URL(path, baseURL).href, { headers: { host: `${host}.localhost`, ...headers }, maxRedirects: 0 })).status();
  for (const host of [shop.slug, "elsewhere"]) {
    for (const path of [`/listing/${id.cheap}`, `/shops/${shop.slug}`, "/favourites"]) {
      expect(await get(host, path, { "x-gemflow-home": "1" }), `${host}${path}`).toBe(404);
    }
  }
  for (const path of ["/", `/?q=${word}`, `/listing/${id.cheap}`, `/shops/${shop.slug}`, "/favourites"]) {
    expect(await get("gemlog", path), path).toBe(200);
  }
});

test("no typeface stands between the letters and the zeros of a price", async ({ browser, baseURL }) => {
  // The zeros come from the second typeface on purpose. A stand-in between the two (next/font adds a
  // resized Arial by itself) drew them at two thirds of their height on every phone that has Arial.
  const page = await stranger(browser, { width: 390, height: 844 });
  for (const path of [`/?q=${word}`, "/my-orders/sign-in"]) {
    await page.goto(at(baseURL, path));
    for (const place of ["h1", "header nav a"]) {
      const fonts = await page.locator(place).first().evaluate((el) => getComputedStyle(el).fontFamily.split(",").map((f) => f.trim()));
      expect(fonts[1], `${path} ${place}: ${fonts}`).toMatch(/mona/i);
      expect(fonts[1]).not.toMatch(/fallback/i);
    }
  }
  await page.context().close();
});

test("pieces that were saved stay on the device, and a piece made private leaves them", async ({ browser, baseURL }) => {
  const page = await stranger(browser, { width: 390, height: 844 });
  await page.goto(at(baseURL, "/favourites"));
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  await page.goto(at(baseURL, `/?q=${word}`), { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Saved pieces, none yet" })).toBeVisible();
  for (const key of ["cheap", "dear"]) {
    const keep = page.getByRole("button", { name: `Save: ${word} ${key}` });
    await keep.click();
    await expect(keep).toHaveAttribute("aria-pressed", "true");
  }
  await expect(page.getByRole("link", { name: "Saved pieces: 2" })).toContainText("2");
  expect((await page.locator("header").boundingBox())!.height, "one line for the logo, the heart and the button").toBeLessThan(165);
  await page.goto(at(baseURL, "/favourites"), { waitUntil: "networkidle" });
  expect(await page.locator("article h3").allTextContents()).toEqual([`${word} dear`, `${word} cheap`]);
  await page.getByRole("button", { name: `Save: ${word} dear` }).click();
  await expect(page.locator("article")).toHaveCount(1);

  await prisma.inventoryItem.update({ where: { id: id.cheap }, data: { visibility: "SHOP" } });
  await page.reload();
  await expect(page.getByText("Nothing here yet")).toBeVisible();
  await prisma.inventoryItem.update({ where: { id: id.cheap }, data: { visibility: "PUBLIC" } });

  // A cookie somebody wrote by hand can't bring a private piece up either.
  await page.context().addCookies([{ name: "gemlog_saved", value: `${id.private}.${id.trade}.${id.closed}`, domain: "gemlog.localhost", path: "/" }]);
  await page.goto(at(baseURL, "/favourites"));
  await expect(page.locator("article")).toHaveCount(0);
  await page.context().close();
});

test("a signed-in trader sees the marketplace, with the way back to their own shop", async ({ browser, baseURL }) => {
  const signedIn = await signIn(browser, "open");
  const page = await stranger(browser);
  await page.context().addCookies((await signedIn.context().cookies()).map((c) => ({ ...c, domain: "gemlog.localhost" })));
  await page.goto(at(baseURL, `/?q=${word}`), { waitUntil: "networkidle" });
  await expect(page.locator("article"), "their own private stock stays out of the public view").toHaveCount(3);
  await page.getByRole("link", { name: "My shop", exact: true }).click();
  await page.waitForURL("**/inventory/marketplace");
  await signedIn.context().close();
  await page.context().close();
});

test("nothing is wider than a small phone, and every control is big enough to tap", async ({ browser, baseURL }) => {
  const page = await stranger(browser, { width: 360, height: 740 });
  for (const path of ["/", `/?q=${word}`, `/?q=nothing-${run}`, `/listing/${id.cheap}`, `/shops/${shop.slug}`, "/favourites"]) {
    await page.goto(at(baseURL, path), { waitUntil: "networkidle" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    const small = await page.locator("a:visible, button:visible, summary:visible, select:visible").evaluateAll((all) =>
      all.filter((e) => !e.closest(".sr-only") && !e.classList.contains("sr-only") && e.getBoundingClientRect().height < 40).map((e) => (e.textContent ?? "").trim().slice(0, 40)));
    expect(small, path).toEqual([]);
  }
  await page.context().close();
});
