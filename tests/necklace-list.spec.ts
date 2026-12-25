import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { callAction, recordServerActions, testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/** Name Necklace fonts, "Many customers": one list for the whole shop, a design for each name, all printed together on A4. */
const db = testDb();
const tw = throwaway("necklace-test", db);
let shop: Awaited<ReturnType<typeof tw.makeBusiness>>;
let other: typeof shop;
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await tw.removeAll();
  shop = await tw.makeBusiness("shop", ["OWNER", "SALES", "CRAFTSMAN", "ACCOUNTANT"], { name: "Necklace Test Shop" });
  other = await tw.makeBusiness("other", ["OWNER"], { name: "Necklace Other Shop" });
});
test.afterEach(async () => {
  const theirs = { where: { businessId: { in: [shop.id, other.id] } } };
  await db.necklaceName.deleteMany(theirs);
  await db.order.deleteMany(theirs);
});
test.afterAll(() => tw.removeAll());

const inShop = (where = {}) => db.necklaceName.findMany({ where: { businessId: shop.id, ...where }, orderBy: { listedAt: "asc" } });
const add = async (page: Page, ...names: string[]) => {
  await page.getByLabel("One name on each line").fill(names.join("\n"));
  await page.getByRole("button", { name: "Add to the list" }).click();
  await expect(page.getByText(/^\d+ names? added\.$/)).toBeVisible();
};
/** What the page does by itself every few seconds, and at once when someone comes back to it. */
const lookAgain = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const SHOTS = process.env.SHOTS_DIR;
const NAMES = ["Basith", "Ayesha", "Nimal", "Dilini", "Fathima", "Kasun", "Jo", "Christopher", "Sanduni", "Zara", "Amal", "Ruwan", "Hiruni", "Maya", "Ishara", "Tharindu", "Nadeesha", "Omar", "Priya", "Lakshmi"];
const MM = 96 / 25.4;
const customer = (page: Page, place: number, name: string) => page.getByRole("listitem", { name: `${place}. ${name}`, exact: true });
const pagesIn = async (pdf: Buffer) => (await PDFDocument.load(pdf)).getPageCount();

test("twenty names, a design for each, one A4 page at real size", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await tw.signIn(browser, "shop", "SALES");
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.goto("/name-necklaces");
  await page.getByRole("link", { name: "Many customers" }).click();
  await expect(page).toHaveURL(/\/name-necklaces\/list$/);

  // One name in letters the designs do not have stays in the box; the rest are added.
  await page.getByLabel("One name on each line").fill([...NAMES.map((n, i) => `${i + 1}. ${n}`), "සිතුමි"].join("\n"));
  await page.getByRole("button", { name: "Add to the list" }).click();
  await expect(page.getByText("Not added: සිතුමි.")).toBeVisible();
  await expect(page.getByLabel("One name on each line")).toHaveValue("සිතුමි");
  await expect(page.getByRole("heading", { name: "2. 20 customers" })).toBeVisible();
  await expect(page.getByText("20 still to choose a design.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print at exact size" })).toBeDisabled();

  const [picture] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download the 12 designs for Ayesha" }).click()]);
  expect(picture.suggestedFilename()).toBe("Ayesha-necklace-designs.png");
  expect(readFileSync(await picture.path()).readUInt32BE(16)).toBe(1440);

  // Customer 1 says design 2, customer 2 says design 5, and so on.
  const chosen = NAMES.map((_, i) => (i === 0 ? 2 : i === 1 ? 5 : (i % 12) + 1));
  for (const [i, name] of NAMES.entries()) await customer(page, i + 1, name).getByLabel("Design chosen").selectOption(String(chosen[i]));
  await customer(page, 1, "Basith").getByLabel("Customer or note").fill("18K yellow gold, Mrs Perera");
  await expect(page.getByText("Every customer has a design.")).toBeVisible();
  await expect(page.getByText("20 necklaces on 1 A4 page, each at its exact size.")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Design \d+ for / })).toHaveCount(20);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/list.png`, fullPage: true });

  // It is still there after leaving the page.
  await expect(page.getByText("Saved for everyone in your shop.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("20 necklaces on 1 A4 page, each at its exact size.")).toBeVisible();

  const save = async (name: string) => {
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name }).click()]);
    if (SHOTS) await d.saveAs(`${SHOTS}/${d.suggestedFilename()}`);
    return readFileSync(await d.path());
  };
  expect(await pagesIn(await save("Printable (PDF)"))).toBe(1);
  expect((await save("Editable (SVG)")).toString().match(/<path /g)).toHaveLength(20);

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("aside")).toBeHidden();
  const cells = page.locator("[data-print-job] [data-necklace]");
  await expect(cells).toHaveCount(20);
  await expect(cells.nth(0)).toContainText("1. BasithDesign 2, 40 x");
  await expect(cells.nth(0)).toContainText("18K yellow gold, Mrs Perera");
  await expect(cells.nth(1)).toContainText("2. AyeshaDesign 5, 40 x");
  expect((await cells.nth(1).locator("svg").boundingBox())!.width / MM).toBeCloseTo(40, 1);
  expect((await page.locator("[data-print-job] [data-ruler]").boundingBox())!.width / MM).toBeCloseTo(50, 1);
  // Nothing is cut off at the side of its own space.
  expect(await cells.locator("p").evaluateAll((ps) => ps.filter((p) => p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 2).map((p) => p.textContent))).toEqual([]);
  expect(await pagesIn(await page.pdf({ preferCSSPageSize: true, ...(SHOTS ? { path: `${SHOTS}/list-printed.pdf` } : {}) }))).toBe(1);
  await page.emulateMedia({ media: "screen" });

  // One width for all, one left out, and wider ones need more paper.
  await page.getByLabel("Same width for all, mm").fill("70");
  await page.getByRole("button", { name: "Use for all" }).click();
  await customer(page, 3, "Nimal").getByLabel("Print this one").uncheck();
  await expect(page.getByText(/^19 necklaces on [2-4] A4 pages, each at its exact size\./)).toBeVisible();
  await page.emulateMedia({ media: "print" });
  expect((await cells.nth(0).locator("svg").boundingBox())!.width / MM).toBeCloseTo(70, 1);
  const sheets = await page.locator("[data-print-job] .label-print-page").count();
  expect(await pagesIn(await page.pdf({ preferCSSPageSize: true }))).toBe(sheets);
  await page.emulateMedia({ media: "screen" });

  // Printed ones leave the list, and can come back.
  await page.getByRole("button", { name: "Printed, take these 19 off the list" }).click();
  await expect(page.getByRole("heading", { name: "2. 1 customer" })).toBeVisible();
  await page.getByText("Printed (19)").click();
  await page.getByRole("button", { name: "Put Zara back on the list" }).click();
  await expect(customer(page, 2, "Zara").getByLabel("Design chosen")).toHaveValue("10");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove Nimal" }).click();
  await expect(page.getByRole("heading", { name: "2. 1 customer" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("two people work on one list: each sees the other's changes and nobody's typing is lost", async ({ browser }) => {
  const seller = await tw.signIn(browser, "shop", "SALES");
  const maker = await tw.signIn(browser, "shop", "CRAFTSMAN");
  await seller.goto("/name-necklaces/list");
  await add(seller, "Basith", "Ayesha", "Nimal");
  await maker.goto("/name-necklaces/list");
  await expect(customer(maker, 3, "Nimal")).toBeVisible();

  // The seller is in the middle of a width while the craftsman's changes arrive.
  const width = customer(seller, 1, "Basith").getByLabel("Width, mm");
  await width.fill("5");
  await customer(maker, 1, "Basith").getByLabel("Design chosen").selectOption("2");
  await customer(maker, 2, "Ayesha").getByLabel("Design chosen").selectOption("5");
  await expect(maker.getByText("Saved for everyone in your shop.")).toBeVisible();
  await expect(customer(seller, 2, "Ayesha").getByLabel("Design chosen")).toHaveValue("5", { timeout: 20_000 }); // by itself
  await expect(width).toHaveValue("5");
  await width.pressSequentially("5");
  await customer(seller, 1, "Basith").getByLabel("Customer or note").fill("Mrs Perera ");
  await expect(customer(seller, 1, "Basith").getByLabel("Design chosen")).toHaveValue("2");
  await expect.poll(async () => (await inShop({ name: "Basith" })).map((n) => [n.design, n.widthMm, n.note])).toEqual([[2, 55, "Mrs Perera "]]);

  // One that is added after the sheet was printed is not marked as printed with it.
  await expect(seller.getByText("2 necklaces on 1 A4 page, each at its exact size.")).toBeVisible();
  await seller.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await customer(maker, 3, "Nimal").getByLabel("Design chosen").selectOption("7");
  await expect(maker.getByText("Saved for everyone in your shop.")).toBeVisible();
  await lookAgain(seller);
  await expect(seller.getByText("3 necklaces on 1 A4 page, each at its exact size.")).toBeVisible();
  await seller.getByRole("button", { name: "Printed, take these 2 off the list" }).click();
  await expect(seller.getByRole("heading", { name: "2. 1 customer" })).toBeVisible();
  await lookAgain(maker);
  await expect(maker.getByText("Printed (2)")).toBeVisible();
  expect((await inShop({ printedAt: null })).map((n) => n.name)).toEqual(["Nimal"]);

  // The connection drops: the choice stays on the screen and is saved when it is back.
  await maker.context().setOffline(true);
  await customer(maker, 1, "Nimal").getByLabel("Design chosen").selectOption("9");
  await expect(maker.getByText("No connection. Trying again…")).toBeVisible();
  await expect(customer(maker, 1, "Nimal").getByLabel("Design chosen")).toHaveValue("9");
  await maker.context().setOffline(false);
  await lookAgain(maker);
  await expect(maker.getByText("Saved for everyone in your shop.")).toBeVisible();
  expect((await inShop({ name: "Nimal" }))[0].design).toBe(9);
});

test("a list that was kept in one browser joins the shared list once, and nothing is lost when it is full", async ({ browser }) => {
  const page = await tw.signIn(browser, "shop", "OWNER");
  const row = (name: string, more = {}) => ({ id: crypto.randomUUID(), name, design: null, widthMm: "40", making: "crafting", note: "", include: true, ...more });
  const key = `necklace-list:${shop.id}`;
  const keep = (kept: object) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(kept)]);
  await page.goto("/dashboard");
  await keep({ rows: [row("Basith", { design: 3, widthMm: "45", making: "engraving", note: "Silver" }), row("Ayesha")], printed: [row("Zara", { design: 7 })] });
  await page.goto("/name-necklaces/list");
  await expect(page.getByText("2 names kept on this device are now on the shared list.")).toBeVisible();
  await expect(customer(page, 1, "Basith").getByLabel("Design chosen")).toHaveValue("3");
  await expect(page.getByText("Printed (1)")).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  await page.reload();
  await expect(page.getByRole("heading", { name: "2. 2 customers" })).toBeVisible();
  expect((await inShop()).map((n) => [n.name, n.design, n.widthMm, n.making, n.note])).toEqual(expect.arrayContaining([["Basith", 3, 45, "engraving", "Silver"], ["Ayesha", null, 40, "crafting", ""], ["Zara", 7, 40, "crafting", ""]]));

  await db.necklaceName.createMany({ data: Array.from({ length: 57 }, () => ({ businessId: shop.id, name: "Filler" })) });
  await keep({ rows: [row("Omar"), row("Priya")], printed: [] });
  await page.reload();
  await expect(page.getByText(/^1 name kept on this device is now on the shared list\. 1 name did not fit and is still kept on this device\./)).toBeVisible();
  expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), key))!).rows.map((r: { name: string }) => r.name)).toEqual(["Priya"]);
  await page.getByLabel("One name on each line").fill("Jo");
  await page.getByRole("button", { name: "Add to the list" }).click();
  await expect(page.getByText("The list holds 60 names. Print or remove some first.")).toBeVisible();
  await expect(page.getByLabel("One name on each line")).toHaveValue("Jo");
  await page.evaluate((k) => localStorage.removeItem(k), key);
});

test("people who neither sell nor make necklaces, and other shops, can't see or change the list", async ({ browser }) => {
  // Everything an allowed person's browser sends, sent again by someone who is not allowed.
  const maker = await tw.signIn(browser, "shop", "CRAFTSMAN");
  const calls = recordServerActions(maker);
  await maker.goto("/dashboard");
  await maker.evaluate(([k, v]) => localStorage.setItem(k, v), [`necklace-list:${shop.id}`, JSON.stringify({ rows: [{ id: crypto.randomUUID(), name: "Kasun" }], printed: [] })]);
  await maker.goto("/name-necklaces/list");
  await expect(customer(maker, 1, "Kasun")).toBeVisible();
  await add(maker, "Basith", "Ayesha", "Nimal");
  await customer(maker, 2, "Basith").getByLabel("Design chosen").selectOption("5");
  await expect(maker.getByRole("img", { name: "Design 5 for Basith" })).toBeVisible();
  await Promise.all([maker.waitForEvent("download"), maker.getByRole("button", { name: "Download the 12 designs for Ayesha" }).click()]);
  await maker.getByRole("button", { name: "Printed, take it off the list" }).click();
  await maker.getByText("Printed (1)").click();
  await maker.getByRole("button", { name: "Put Basith back on the list" }).click();
  await expect(maker.getByText("Basith is back on the list.")).toBeVisible();
  maker.once("dialog", (d) => d.accept());
  await maker.getByRole("button", { name: "Remove Nimal" }).click();
  await expect(maker.getByRole("heading", { name: "2. 3 customers" })).toBeVisible();
  await lookAgain(maker);
  await expect.poll(() => new Set(calls.map((c) => c.id)).size).toBe(9); // load, bring, add, save, printed, back, remove, and the two drawings
  await maker.close();

  const before = JSON.stringify(await inShop());
  const accountant = await tw.signIn(browser, "shop", "ACCOUNTANT");
  await accountant.goto("/name-necklaces/list");
  await expect(accountant.getByText("You don't have access to this page.")).toBeVisible();
  await expect(accountant.getByLabel("One name on each line")).toHaveCount(0);
  for (const call of calls) expect((await callAction(accountant, call, call.body)).text).not.toMatch(/Basith|Ayesha|Kasun|"path"/);
  expect(JSON.stringify(await inShop())).toBe(before);

  // Another shop's owner may use their own list, and nothing they send reaches this one.
  const stranger = await tw.signIn(browser, "other", "OWNER");
  await stranger.goto("/name-necklaces/list");
  const ids = (await inShop()).map((n) => n.id);
  for (const call of calls) await callAction(stranger, call, call.body);
  for (const call of calls.filter((c) => ids.some((id) => c.body.includes(id)))) {
    for (const id of ids) await callAction(stranger, call, call.body.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, id));
  }
  expect(JSON.stringify(await inShop())).toBe(before);
  for (const n of await db.necklaceName.findMany({ where: { businessId: other.id } })) expect(ids).not.toContain(n.id);
});

test("on a phone: each customer's picture and the sheet go to the share window", async ({ browser }) => {
  const state = await (await tw.signIn(browser, "shop", "OWNER")).context().storageState();
  const page = await (await browser.newContext({ storageState: state, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    Object.assign(Navigator.prototype, { canShare: () => true, share: async ({ files }: { files: File[] }) => void files.forEach((f) => shared.push(`${f.name} ${f.size > 1000}`)) });
  });
  await page.goto("/name-necklaces/list");
  await add(page, "Basith", "Ayesha", "Nimal");
  await page.getByRole("button", { name: "Share the 12 designs for Ayesha" }).click();
  const shared = () => page.evaluate(() => (window as unknown as { shared: string[] }).shared);
  await expect.poll(shared).toEqual(["Ayesha-necklace-designs.png true"]);
  await customer(page, 2, "Ayesha").getByLabel("Design chosen").selectOption("5");
  await page.getByRole("button", { name: "Share PDF" }).click();
  await expect.poll(async () => (await shared())[1]).toBe("name-necklaces-1.pdf true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/list-phone.png`, fullPage: true });
});

const order = (b: typeof shop, orderNumber: string, productOrService: string, staff: string, customerId?: string) => {
  const day = new Date(Date.now() + 5 * 86_400_000);
  return db.order.create({ data: { businessId: b.id, orderNumber, orderType: "Name necklace", productOrService, customerId, branchId: b.branchId, primaryStaffId: b.staff[staff], createdById: b.staff.OWNER, originalDeadline: day, currentDeadline: day } });
};

test("a necklace of an order: added there, chosen on the list, and the workshop reads it on the order", async ({ browser }) => {
  const mrs = await db.customer.create({ data: { businessId: shop.id, branchId: shop.branchId, name: "Mrs Perera" } });
  const hers = await order(shop, "ORD-TEST-HERS", "Necklace in silver", "SALES", mrs.id);
  const secret = await order(shop, "ORD-TEST-SECRET", "Surprise for Mr Silva", "OWNER");
  const elsewhere = await order(other, "ORD-TEST-ELSEWHERE", "Another shop's order", "OWNER");

  const seller = await tw.signIn(browser, "shop", "SALES");
  const calls = recordServerActions(seller);
  await seller.goto(`/orders/${hers.id}`);
  await seller.getByText("Is this a name necklace? Add the name").click();
  await seller.getByLabel("Name on the necklace").fill("Basith\nසිතුමි");
  await seller.getByRole("button", { name: "Add to this order" }).click();
  const onOrder = (page: Page) => page.getByRole("listitem", { name: "Basith", exact: true });
  await expect(onOrder(seller).getByText("Waiting for the customer's choice")).toBeVisible();
  expect((await inShop()).map((n) => [n.name, n.orderId, n.note])).toEqual([["Basith", hers.id, "Mrs Perera"]]);
  const addCall = calls.find((c) => c.body.includes(hers.id))!;

  // The customer answers: design 5, 45 mm.
  await onOrder(seller).getByRole("link", { name: "Send designs and choose" }).click();
  const row = customer(seller, 1, "Basith");
  await expect(row.getByLabel("Order (optional)")).toHaveValue(hers.id);
  await expect(row.getByLabel("Customer or note")).toHaveValue("Mrs Perera");
  await expect(row.getByLabel("Order (optional)").locator("option")).toHaveText(["No order", "Mrs Perera, Necklace in silver, ORD-TEST-HERS"]);
  await row.getByLabel("Design chosen").selectOption("5");
  await row.getByLabel("Width, mm").fill("45");
  await row.getByLabel("Width, mm").blur();
  await expect(seller.getByText("Saved for everyone in your shop.")).toBeVisible();
  await expect(seller.locator("[data-print-job] [data-necklace]")).toContainText("ORD-TEST-HERS");
  if (SHOTS) await seller.screenshot({ path: `${SHOTS}/order-list.png`, fullPage: true });
  await row.getByRole("link", { name: "Open the order" }).click();
  await expect(onOrder(seller).getByText(/^Design 5 \(.+\), 45 x [\d.]+ mm$/)).toBeVisible();
  // Changed again, and back to the order through the menu: never the order as this browser first saw it.
  await onOrder(seller).getByRole("link", { name: "Change on the list" }).click();
  await row.getByLabel("Design chosen").selectOption("6");
  await expect(seller.getByText("Saved for everyone in your shop.")).toBeVisible();
  await seller.getByRole("link", { name: "Orders Handling" }).click();
  await seller.locator('a[href="/orders/all"]').first().click();
  await seller.locator(`a[href="/orders/${hers.id}"]`).first().click();
  await expect(onOrder(seller).getByText(/^Design 6 /)).toBeVisible();
  await db.necklaceName.updateMany({ where: { orderId: hers.id }, data: { design: 5 } });

  // The craftsman, who isn't on this order, reads the same and prints that one at the agreed size.
  const maker = await tw.signIn(browser, "shop", "CRAFTSMAN");
  await maker.goto(`/orders/${hers.id}`);
  await expect(onOrder(maker).getByRole("img", { name: "Design 5 for Basith" })).toBeVisible();
  await tw.shot(maker, "order-necklace");
  await tw.shot(maker, "order-necklace-phone", 390, 844);
  await onOrder(maker).getByRole("link", { name: "Print this one" }).click();
  await expect(maker.getByLabel(/width/i).first()).toHaveValue("45");
  await maker.goto("/name-necklaces/list");
  await maker.getByRole("button", { name: "Printed, take it off the list" }).click();
  await maker.getByText("Printed (1)").click();
  await maker.getByRole("link", { name: "ORD-TEST-HERS" }).click();
  await expect(onOrder(maker).getByText(/^Printed /)).toBeVisible();

  // A name already on the list is tied to an order, and the seller learns nothing about an order that isn't theirs but its number.
  await maker.goto("/name-necklaces/list");
  await add(maker, "Ayesha");
  await customer(maker, 1, "Ayesha").getByLabel("Order (optional)").selectOption(secret.id);
  await expect.poll(async () => (await inShop({ name: "Ayesha" }))[0].orderId).toBe(secret.id);
  await seller.goto("/name-necklaces/list");
  await expect(customer(seller, 1, "Ayesha").getByLabel("Order (optional)")).toHaveValue(secret.id);
  await expect(customer(seller, 1, "Ayesha").getByRole("link", { name: "Open the order" })).toHaveCount(0);
  expect(await seller.content()).not.toContain("Mr Silva");
  await customer(seller, 1, "Ayesha").getByLabel("Order (optional)").selectOption(hers.id);
  await expect.poll(async () => (await inShop({ name: "Ayesha" }))[0].orderId).toBe(hers.id);
  const saveCall = calls.filter((c) => c.body.includes(hers.id)).at(-1)!;

  // Sent by hand: an order they may not open, or another shop's, is refused, and people who can't use the list add nothing.
  await db.necklaceName.updateMany({ where: { businessId: shop.id, name: "Ayesha" }, data: { orderId: null } });
  const state = async () => JSON.stringify((await inShop()).map((n) => [n.name, n.orderId]));
  const before = await state();
  for (const id of [secret.id, elsewhere.id]) for (const call of [addCall, saveCall]) await callAction(seller, call, call.body.replaceAll(hers.id, id));
  const accountant = await tw.signIn(browser, "shop", "ACCOUNTANT");
  await accountant.goto("/dashboard");
  const stranger = await tw.signIn(browser, "other", "OWNER");
  await stranger.goto("/dashboard");
  for (const page of [accountant, stranger]) for (const call of [addCall, saveCall]) await callAction(page, call, call.body);
  expect(await state()).toBe(before);
  expect(await db.necklaceName.count({ where: { businessId: other.id, orderId: { not: null } } })).toBe(0);
  await callAction(seller, saveCall, saveCall.body);
  expect(await state()).not.toBe(before); // the same call, with their own order, does work

  // An order that goes leaves the necklace.
  await db.order.delete({ where: { id: hers.id } });
  expect((await inShop({ name: "Basith" }))[0].orderId).toBeNull();
});

test("accounts with only one of the two tools, or a plan without orders, get no dead ends", async ({ browser }) => {
  const made = await order(shop, "ORD-TEST-ONE", "Name necklace: Zara", "OWNER");
  await db.necklaceName.create({ data: { businessId: shop.id, name: "Zara", design: 7, orderId: made.id } });
  const page = await tw.signIn(browser, "shop", "OWNER");
  try {
    await db.business.update({ where: { id: shop.id }, data: { tools: ["jobs"] } });
    await page.goto(`/orders/${made.id}`);
    await expect(page.getByRole("img", { name: "Design 7 for Zara" })).toBeVisible();
    await expect(page.locator('a[href^="/name-necklaces"]')).toHaveCount(0);
    await expect(page.getByLabel("Name on the necklace")).toHaveCount(0);
    for (const data of [{ tools: ["necklaces"] }, { tools: [], plan: "FREE" as const, grantedFree: false }]) {
      await db.business.update({ where: { id: shop.id }, data });
      await page.goto("/name-necklaces/list");
      await expect(customer(page, 1, "Zara")).toBeVisible();
      await expect(page.getByLabel("Order (optional)")).toHaveCount(0);
      await expect(page.locator('main a[href^="/orders"]')).toHaveCount(0);
    }
  } finally {
    await db.business.update({ where: { id: shop.id }, data: { tools: [], plan: "PRO", grantedFree: true } });
  }
});
