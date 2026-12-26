import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { throwaway } from "./support/throwaway";

/** Short invoice numbers: INV-0220 after INV-0219, per business, one each, none twice. */
const prisma = new PrismaClient();
const { run, makeBusiness, signIn, removeAll } = throwaway("invn", prisma);
let shop: Awaited<ReturnType<typeof makeBusiness>>;
let other: Awaited<ReturnType<typeof makeBusiness>>;
let stone: string;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  shop = await makeBusiness("shop", ["OWNER", "SALES"], { name: `Numbers ${run}` });
  other = await makeBusiness("other", ["OWNER"], { name: `Other numbers ${run}` });
  await prisma.business.update({ where: { id: shop.id }, data: { lastInvoiceNumber: 219 } });
  const piece = (b: typeof shop) => prisma.inventoryItem.create({ data: { businessId: b.id, branchId: b.branchId, sku: "NR-1", name: "Numbered sapphire", category: "LOOSE_STONE", costPrice: 10, sellingPrice: 100, quantity: 10 } });
  stone = (await piece(shop)).id;
  await piece(other);
});
test.afterAll(async () => {
  await removeAll();
  await prisma.$disconnect();
});

const numbers = async () => (await prisma.sale.findMany({ where: { businessId: shop.id }, orderBy: { invoiceNumber: "asc" }, select: { invoiceNumber: true } })).map((s) => s.invoiceNumber);
const last = async () => (await prisma.business.findUniqueOrThrow({ where: { id: shop.id } })).lastInvoiceNumber;
async function ready(page: Page) {
  await page.goto("/sales/new", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "+ Add item" }).click();
  await page.getByRole("button", { name: "Paid in full" }).click();
}
const save = (page: Page) => page.locator('form:has(input[name="itemsJson"]) button[type="submit"]').click();
const saved = (page: Page) => page.waitForURL((u) => /\/sales\/(?!new)/.test(u.pathname));

test("the number goes on from the last one and is on the invoice; another business has its own", async ({ browser }) => {
  const [mine, theirs] = await Promise.all([signIn(browser, "shop"), signIn(browser, "other")]);
  for (const [page, number] of [[mine, "INV-0220"], [theirs, "INV-0001"]] as const) {
    await ready(page);
    await save(page);
    await saved(page);
    await expect(page.getByText(`Invoice ${number}`)).toBeVisible();
    await page.context().close();
  }
});

test("two sales at the same moment get two numbers, and a sale that fails uses none", async ({ browser }) => {
  const [a, b] = await Promise.all([signIn(browser, "shop"), signIn(browser, "shop", "SALES")]);
  await Promise.all([ready(a), ready(b)]);
  await Promise.all([save(a), save(b)]);
  await Promise.all([saved(a), saved(b)]);
  expect(await numbers()).toEqual(["INV-0220", "INV-0221", "INV-0222"]);

  // One piece left, and both sell it.
  await prisma.inventoryItem.update({ where: { id: stone }, data: { quantity: 1 } });
  await Promise.all([ready(a), ready(b)]);
  await Promise.all([save(a), save(b)]);
  await expect.poll(async () => [a, b].filter((p) => /\/sales\/(?!new)/.test(new URL(p.url()).pathname)).length).toBe(1);
  await a.waitForTimeout(1000);
  expect(await numbers()).toEqual(["INV-0220", "INV-0221", "INV-0222", "INV-0223"]);
  expect(await last()).toBe(223);
  await Promise.all([a.context().close(), b.context().close()]);
});

test("pieces sold from a memo take the next number too; pieces that come back take none", async ({ browser }) => {
  const broker = await prisma.broker.create({ data: { businessId: shop.id, branchId: shop.branchId, name: `Broker ${run}`, createdById: shop.staff.OWNER } });
  const out = await prisma.inventoryItem.create({ data: { businessId: shop.id, branchId: shop.branchId, sku: "NR-2", name: "Stone on memo", category: "LOOSE_STONE", costPrice: 10, sellingPrice: 100, quantity: 0 } });
  const memo = await prisma.brokerMemo.create({
    data: { businessId: shop.id, memoNumber: `M-${run}`, brokerId: broker.id, branchId: shop.branchId, createdById: shop.staff.OWNER, items: { create: { businessId: shop.id, inventoryItemId: out.id, quantity: 2, valueEach: 100 } } },
  });
  const page = await signIn(browser, "shop");
  page.on("dialog", (d) => void d.accept());
  for (const [field, sales] of [["Returned", 4], ["Sold", 5]] as const) {
    await page.goto(`/brokers/${broker.id}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Record returned or sold" }).click();
    await page.getByLabel(field, { exact: true }).fill("1");
    await page.locator('form:has(input[name="itemReturnsJson"]) button[type="submit"]').click();
    await expect.poll(async () => (await prisma.brokerMemoItem.findFirstOrThrow({ where: { memoId: memo.id } }))[field === "Sold" ? "soldQuantity" : "returnedQuantity"]).toBe(1);
    expect((await numbers()).length).toBe(sales);
  }
  expect((await numbers()).at(-1)).toBe("INV-0224");
  await page.context().close();
});
