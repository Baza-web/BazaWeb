import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { loginAs } from "./support/accounts";
import { throwaway } from "./support/throwaway";

/**
 * A business's brands as shops of their own on the marketplace. Needs the same
 * settings as tests/marketplace.spec.ts (GEMFLOW_HOME_HOST=gemlog.localhost).
 */
const prisma = new PrismaClient();
const { run, makeBusiness, signIn, removeAll, shot } = throwaway("brsh", prisma);
const market = (baseURL: string | undefined, path: string) => `http://gemlog.localhost:${new URL(baseURL!).port}${path}`;
let mine: Awaited<ReturnType<typeof makeBusiness>>;
let theirs: { brand: string; item: string };
const brand: Record<string, string> = {};
const item: Record<string, string> = {};
const slug = (name: string) => `brsh-${name}-${run}`;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  mine = await makeBusiness("house", ["OWNER", "SALES"], { name: `House ${run}` });
  for (const [key, on] of [["gem", true], ["silver", true], ["closed", false]] as const) {
    brand[key] = (await prisma.brand.create({ data: { businessId: mine.id, name: `Brand ${key} ${run}`, marketOn: on, marketSlug: slug(key), marketAbout: key === "gem" ? "Stones from Ratnapura." : null } })).id;
  }
  for (const key of ["gem", "silver", "closed", "plain"]) {
    item[key] = (await prisma.inventoryItem.create({ data: { businessId: mine.id, branchId: mine.branchId, brandId: brand[key], sku: `BR-${key}`, name: `Piece ${key} ${run}`, category: "LOOSE_STONE", costPrice: 1, sellingPrice: 100, visibility: "PUBLIC" } })).id;
  }
  const other = await makeBusiness("other", ["OWNER"], { name: `Other ${run}` });
  const otherBrand = await prisma.brand.create({ data: { businessId: other.id, name: `Other brand ${run}` } });
  theirs = { brand: otherBrand.id, item: (await prisma.inventoryItem.create({ data: { businessId: other.id, branchId: other.branchId, sku: "OT-1", name: `Other piece ${run}`, category: "LOOSE_STONE", costPrice: 1, sellingPrice: 100 } })).id };
});
test.afterAll(async () => {
  await removeAll();
  await prisma.$disconnect();
});

test("each brand's shop has only its own pieces, and says whose it is", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/shops/${slug("gem")}`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Brand gem ${run}`);
  await expect(page.getByText(`A House ${run} brand`)).toBeVisible();
  await expect(page.getByText("Stones from Ratnapura.")).toBeVisible();
  await expect(page.getByText(`Piece gem ${run}`)).toHaveCount(1);
  for (const other of ["silver", "closed", "plain"]) await expect(page.getByText(`Piece ${other} ${run}`)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Shops of the same business" }).getByRole("link", { name: `House ${run}` }).click();
  // The business's own shop: pieces without a brand, and those of a brand whose shop is off.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`House ${run}`);
  for (const [key, n] of [["plain", 1], ["closed", 1], ["gem", 0], ["silver", 0]] as const) await expect(page.getByText(`Piece ${key} ${run}`)).toHaveCount(n);
});

test("a shop that is off has no page, and nobody finds it by its name", async ({ page, baseURL }) => {
  expect((await page.goto(market(baseURL, `/shops/${slug("closed")}`)))?.status()).toBe(404);
  await page.goto(market(baseURL, `/?q=${encodeURIComponent(`Brand closed ${run}`)}`));
  await expect(page.getByText(`Piece closed ${run}`)).toHaveCount(0);
  await page.goto(market(baseURL, `/?q=${encodeURIComponent(`Brand silver ${run}`)}`));
  await expect(page.getByText(`Piece silver ${run}`)).toHaveCount(1);
});

test("a piece names its brand's shop, and the others count as other shops", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/listing/${item.gem}`));
  const seller = page.locator("#seller");
  await expect(seller).toContainText(`Brand gem ${run}`);
  await expect(seller).toContainText(`A House ${run} brand`);
  await expect(seller.getByRole("link", { name: "View shop" })).toHaveAttribute("href", `/shops/${slug("gem")}`);
  await expect(page.getByRole("heading", { name: "From other shops" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `More from Brand gem ${run}` })).toHaveCount(0);
});

test("an order remembers the brand's shop, and goes to the business", async ({ page, baseURL }) => {
  await page.goto(market(baseURL, `/buy/${item.silver}`));
  const email = `buyer.${run}@example.com`;
  for (const [label, value] of [["Your name", "Test Buyer"], ["WhatsApp number", "+66812345678"], ["Country", "Thailand"], ["Address", "12 Test Road, Bangkok 10500"]] as const) await page.getByLabel(label).first().fill(value);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(`Br!${run}-long-enough-9`);
  await page.getByRole("button", { name: /Place order/ }).click();
  await page.waitForURL(/\/my-orders\/[a-z0-9]+/);
  await expect(page.getByText(`Sold by Brand silver ${run}`)).toBeVisible();
  const order = await prisma.marketOrder.findFirstOrThrow({ where: { itemId: item.silver } });
  expect([order.businessId, order.brandId]).toEqual([mine.id, brand.silver]);
  await prisma.marketOrder.deleteMany({ where: { businessId: mine.id } });
  await prisma.marketBuyer.deleteMany({ where: { email } });
});

const PAGE = "/inventory/marketplace/brands";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("the owner opens a shop for a brand, dresses it, and closes it again", async ({ browser, baseURL }) => {
  const page = await signIn(browser, "house", "OWNER");
  await page.goto(PAGE);
  await expect(page.getByText("Your main shop", { exact: true })).toBeVisible();
  await shot(page, "brand-shops", 1280, 900);
  await page.getByRole("link", { name: new RegExp(`Brand closed ${run}`) }).click();
  await page.getByRole("button", { name: /Open a shop for/ }).click();
  await expect(page.getByRole("status")).toContainText("The shop is open");
  await expect(page.locator("dl > div").filter({ hasText: "For sale" })).toContainText("1");
  await page.getByLabel("Name", { exact: true }).fill(`New name ${run}`);
  await page.getByLabel("About this shop").fill("Cut in Beruwala.");
  await page.getByLabel("Logo").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "isn't a picture" })).toBeVisible();
  await page.getByLabel("Logo").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await shot(page, "brand-shop", 1280, 900);
  await shot(page, "brand-shop-phone", 390, 844);
  // The address it had before stays, though the name is new.
  const buyer = await page.context().newPage();
  await buyer.goto(market(baseURL, `/shops/${slug("closed")}`));
  await expect(buyer.getByRole("heading", { level: 1 })).toHaveText(`New name ${run}`);
  await expect(buyer.getByText("Cut in Beruwala.")).toBeVisible();
  await page.getByText("Close this shop").click();
  await page.getByRole("button", { name: "Close the shop" }).click();
  await expect(page.getByRole("status")).toContainText("The shop is closed");
  expect((await buyer.goto(market(baseURL, `/shops/${slug("closed")}`)))?.status()).toBe(404);
  await page.context().close();
});

test("a new shop never gets the address of a business or of another brand", async ({ browser }) => {
  const page = await signIn(browser, "house", "OWNER");
  const business = await prisma.business.findUniqueOrThrow({ where: { id: mine.id } });
  const add = async (name: string) => {
    await page.goto(PAGE);
    await page.getByLabel("Name of the shop").fill(name);
    await page.getByRole("button", { name: "Add this shop" }).click();
  };
  // As an address, this name is the business's own slug.
  await add(business.slug.replace(/-/g, " "));
  await expect(page.getByRole("status")).toContainText("The shop is ready");
  const made = await prisma.brand.findFirstOrThrow({ where: { businessId: mine.id, name: business.slug.replace(/-/g, " ") }, include: { project: true } });
  expect(made.marketOn).toBe(true);
  expect(made.marketSlug).toBeTruthy();
  expect(made.marketSlug).not.toBe(business.slug);
  expect(made.project).not.toBeNull();
  await add(`brand GEM ${run}`);
  await expect(page.getByRole("alert").filter({ hasText: "already" })).toBeVisible();
  await page.context().close();
});

test("ticked pieces move to a brand, and only this business's", async ({ browser }) => {
  const page = await signIn(browser, "house", "OWNER");
  await page.goto("/inventory/marketplace?brand=none");
  await expect(page.getByText(`Piece plain ${run}`, { exact: true })).toBeVisible();
  await expect(page.getByText(`Piece gem ${run}`)).toHaveCount(0);
  await shot(page, "divide-stock", 1280, 900);
  // Somebody else's piece and brand, put into the page by hand.
  await page.locator('input[name="itemId"]').first().evaluate((el, id) => { (el as HTMLInputElement).value = id; (el as HTMLInputElement).checked = true; }, theirs.item);
  await page.locator("#toBrand").selectOption(brand.gem);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Nothing to change");
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: theirs.item } })).brandId).toBeNull();
  await page.locator('input[name="itemId"]').first().check();
  await page.locator("#toBrand option").nth(1).evaluate((el, id) => { (el as HTMLOptionElement).value = id; }, theirs.brand);
  await page.locator("#toBrand").selectOption(theirs.brand);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose the brand" })).toBeVisible();
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: item.plain } })).brandId).toBeNull();
  await page.locator('input[name="itemId"]').first().check();
  await page.locator("#toBrand").selectOption(brand.gem);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("1 item moved to");
  expect((await prisma.inventoryItem.findUniqueOrThrow({ where: { id: item.plain } })).brandId).toBe(brand.gem);
  // Another business's brand has no page here.
  expect((await page.goto(`${PAGE}/${theirs.brand}`))?.status()).toBe(404);
  await page.context().close();
});

test("a salesperson can't look at or change the shops", async ({ browser }) => {
  const page = await signIn(browser, "house", "SALES");
  for (const path of [PAGE, `${PAGE}/main`, `${PAGE}/${brand.gem}`]) {
    await page.goto(path);
    await expect(page.getByText("You don't have access to this page.")).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Brand shops" })).toHaveCount(0);
  await page.context().close();
});

/** Only the platform's own business has one (src/lib/houseShops.ts), so this borrows it and puts everything back. */
test("at the shop for personal pieces a buyer sees their own name, and asks for that design", async ({ page, browser, baseURL }) => {
  const house = await prisma.business.findUniqueOrThrow({ where: { id: "default-business" }, select: { whatsappContactNumber: true, branches: { take: 1, select: { id: true } } } });
  const silver = await prisma.brand.create({ data: { businessId: "default-business", name: `Silver ${run}`, marketName: "Silver Boutique", marketOn: true, marketSlug: slug("personal") } });
  const piece = await prisma.inventoryItem.create({ data: { businessId: "default-business", branchId: house.branches[0].id, brandId: silver.id, sku: `BR-P-${run}`, name: `Personal ${run}`, category: "NECKLACE", costPrice: 1, sellingPrice: 100, choiceNames: ["Yellow Gold", "Silver", "Rose Gold", "Rhodium"], choicePrices: [100, 100, 100, 100], visibility: "PUBLIC" } });
  await prisma.business.update({ where: { id: "default-business" }, data: { whatsappContactNumber: "94770000000" } });
  try {
    await page.goto(market(baseURL, `/shops/${slug("personal")}`));
    await expect(page.getByText("Personalised jewellery, made for you.")).toBeVisible();
    await expect(page.getByRole("img", { name: "A sample name as a necklace, design 1" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ask for design/ })).toHaveCount(0);
    await page.getByLabel("Name on the necklace").fill("Amina");
    await page.getByRole("button", { name: "Show it" }).click();
    await expect(page.getByRole("img", { name: "Amina as a necklace, design 1" })).toBeVisible();
    await page.getByRole("radio", { name: /^Design 4,/ }).check({ force: true });
    const ask = page.getByRole("link", { name: "Ask for design 4" });
    expect(decodeURIComponent((await ask.getAttribute("href"))!)).toBe("https://wa.me/94770000000?text=Hi Silver Boutique, I would like a name necklace. Name: Amina. Design 4.");
    await page.getByRole("radio", { name: "Rose gold" }).check({ force: true });
    expect(decodeURIComponent((await ask.getAttribute("href"))!)).toMatch(/Design 4\. In sterling silver, rose gold plated\.$/);
    await shot(page, "silver-name");
    await page.goto(market(baseURL, `/shops/${slug("personal")}?name=${encodeURIComponent("愛")}`));
    await expect(page.locator("#necklace-problem")).toContainText("can't draw these letters");
    // Nobody else's shop has it.
    await page.goto(market(baseURL, `/shops/${slug("gem")}`));
    await expect(page.getByLabel("Name on the necklace")).toHaveCount(0);
    await page.goto(market(baseURL, `/listing/${item.gem}`));
    await expect(page.getByRole("link", { name: "Buy it" })).toBeVisible();
    await expect(page.getByLabel(/Your name or letters on it/)).toHaveCount(0);

    // On the piece itself: small, and the letters go along to WhatsApp and into the order.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(market(baseURL, `/listing/${piece.id}`), { waitUntil: "networkidle" });
    // Shopify only says "Rose Gold"; a buyer reads that it is plated silver, and plain silver comes first.
    const plating = page.getByRole("group", { name: /^Sterling silver/ });
    await expect(plating.getByRole("radio")).toHaveCount(4);
    await expect(plating.getByRole("radio", { name: "Plain silver" })).toBeChecked();
    await expect(page.getByText("Choose from")).toHaveCount(0);
    const chat = page.getByRole("link", { name: "Message the seller on WhatsApp" });
    const plain = await chat.getAttribute("href");
    await page.getByLabel(/Your name or letters on it/).fill("  Amina  & Jo ");
    await page.getByLabel(/Your name or letters on it/).press("Enter");
    await expect(page.getByRole("img", { name: "Amina & Jo in design 1" })).toBeVisible();
    await page.getByRole("radio", { name: /^Design 5,/ }).check({ force: true });
    await expect(page.getByRole("img", { name: "Amina & Jo in design 5" })).toBeVisible();
    await plating.getByRole("radio", { name: "Rose gold" }).check({ force: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("on-the-piece.png"), fullPage: true });
    expect(decodeURIComponent((await chat.getAttribute("href"))!.slice(plain!.length))).toBe(" In sterling silver, rose gold plated. On it: “Amina & Jo”, design 5.");
    await page.getByRole("link", { name: "Buy it" }).click();
    await page.waitForURL(/\/buy\//);
    await expect(page.getByRole("img", { name: "Amina & Jo in design 5" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Rose gold" })).toBeChecked();
    await page.locator("#lettering-help").scrollIntoViewIfNeeded();
    await expect(page.locator("label").filter({ has: page.getByRole("radio", { name: /^Design 5,/ }) })).toBeInViewport({ ratio: 0.9 });
    await page.screenshot({ path: test.info().outputPath("in-the-order.png"), fullPage: true });
    // Enter in the box draws; it doesn't send the order.
    await page.waitForLoadState("networkidle");
    await page.getByLabel(/Your name or letters on it/).fill("Amina");
    await page.getByLabel(/Your name or letters on it/).press("Enter");
    await expect(page.getByRole("img", { name: "Amina in design 5" })).toBeVisible();
    await page.getByLabel("Your name", { exact: true }).fill("Ann Buyer");
    await page.getByLabel("WhatsApp number").fill("+94771234567");
    await page.getByLabel("Country").fill("Sri Lanka");
    await page.getByLabel("Address, town and postcode").fill("1 Test Street, Colombo 3");
    await page.getByLabel("Email").fill(`brsh-${run}@example.com`);
    await page.getByLabel("Choose a password").fill(`Lettering ${run} test`);
    await page.getByRole("button", { name: /^Place order/ }).click();
    await page.waitForURL(/new=1$/);
    await expect(page.getByRole("region", { name: "On the piece" })).toContainText("AminaDesign 5, Pacifico");
    const order = await prisma.marketOrder.findFirstOrThrow({ where: { itemId: piece.id } });
    expect([order.lettering, order.letteringDesign, order.itemName]).toEqual(["Amina", 5, `Personal ${run}, sterling silver, rose gold plated`]);
    await page.screenshot({ path: test.info().outputPath("my-order.png"), fullPage: true });

    // The shop reads it, and opens the same name and design in its own tool.
    const staff = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await loginAs(staff, "OWNER");
    await staff.goto(`/market-orders/${order.id}`);
    await expect(staff.getByRole("img", { name: "Amina in design 5" })).toBeVisible();
    await staff.screenshot({ path: test.info().outputPath("shop-order.png"), fullPage: true });
    await staff.getByRole("link", { name: "Open in Name Necklace fonts" }).click();
    await expect(staff.getByLabel("Name on the necklace")).toHaveValue("Amina");
    await staff.close();
  } finally {
    const orders = await prisma.marketOrder.findMany({ where: { itemId: piece.id }, select: { id: true, buyerId: true } });
    await prisma.notification.deleteMany({ where: { link: { in: orders.map((o) => `/market-orders/${o.id}`) } } });
    await prisma.marketOrderNote.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
    await prisma.marketOrder.deleteMany({ where: { itemId: piece.id } });
    await prisma.marketBuyer.deleteMany({ where: { id: { in: orders.map((o) => o.buyerId) } } });
    await prisma.business.update({ where: { id: "default-business" }, data: { whatsappContactNumber: house.whatsappContactNumber } });
    await prisma.inventoryItem.delete({ where: { id: piece.id } });
    await prisma.brand.delete({ where: { id: silver.id } });
  }
});
