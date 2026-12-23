import crypto from "node:crypto";
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEMO_ACCOUNTS, loginAs } from "./support/accounts";

/**
 * Cross-tenant checks for inventory QR labels: a second, completely separate
 * business ("B") is created straight in the database, then every surface of
 * the feature is exercised from the demo business ("A") and anonymously to
 * prove none of B's data crosses over — and that the public scan page shows
 * each code's OWN business no matter whose staff cookie the visitor carries.
 *
 * Uses its own un-extended PrismaClient for setup/assertions on purpose:
 * this is the test harness looking at ground truth, not app code.
 *
 * Needs the same seeded database as the RBAC matrix suite (`prisma:seed` +
 * `seed:demo`) and DATABASE_URL pointing at it.
 */
const prisma = new PrismaClient();

const B = {
  businessName: "Tenant Isolation Test Co",
  slug: "tenant-isolation-test-co",
  ownerEmail: "owner.tenant-b@example.com",
  // Made up fresh on every run: the account exists only between beforeAll
  // and afterAll, and nothing outside this file ever needs to sign in to it.
  ownerPassword: `Tb!${crypto.randomBytes(12).toString("base64url")}`,
  sku: "TENANTB-001",
  itemName: "Tenant B Private Emerald",
  templateName: "Tenant B private template",
  code: "TB2345ZZ",
  price: 987654,
};

let bItemId = "";
let bTemplateId = "";
let aItemId = "";
let aCode = "";
let aLabelQrId = "";

async function removeBusinessB() {
  const business = await prisma.business.findUnique({ where: { slug: B.slug } });
  if (!business) return;
  const where = { businessId: business.id };
  await prisma.qRScan.deleteMany({ where });
  await prisma.qRCode.deleteMany({ where });
  await prisma.labelTemplate.deleteMany({ where });
  await prisma.inventoryItem.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.staffActivityLog.deleteMany({ where });
  await prisma.staff.deleteMany({ where });
  await prisma.branch.deleteMany({ where });
  await prisma.business.delete({ where: { id: business.id } });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await removeBusinessB();
  const business = await prisma.business.create({
    data: { name: B.businessName, slug: B.slug, plan: "PRO", grantedFree: true, labelTemplatesSeeded: true },
  });
  const branch = await prisma.branch.create({ data: { name: "B Main Branch", businessId: business.id } });
  const owner = await prisma.staff.create({
    data: {
      name: "Tenant B Owner",
      email: B.ownerEmail,
      passwordHash: await bcrypt.hash(B.ownerPassword, 10),
      role: "OWNER",
      branchId: branch.id,
      businessId: business.id,
    },
  });
  const item = await prisma.inventoryItem.create({
    data: {
      businessId: business.id,
      branchId: branch.id,
      sku: B.sku,
      name: B.itemName,
      category: "LOOSE_STONE",
      gemstoneType: "Emerald",
      caratWeight: 1.75,
      costPrice: 111111,
      sellingPrice: B.price,
    },
  });
  bItemId = item.id;
  await prisma.qRCode.create({
    data: {
      businessId: business.id,
      code: B.code,
      label: `Item label · ${B.sku}`,
      targetType: "PRODUCT",
      targetId: item.id,
      inventoryItemId: item.id,
      createdById: owner.id,
    },
  });
  const template = await prisma.labelTemplate.create({
    data: { businessId: business.id, name: B.templateName, widthMm: 41, heightMm: 17, qrSizeMm: 13 },
  });
  bTemplateId = template.id;

  // One of business A's own demo items, with its label code (issued the same
  // way the app does it, in case nobody has opened the item yet).
  const aItem = await prisma.inventoryItem.findFirstOrThrow({ where: { sku: "DEMO-LS001" } });
  aItemId = aItem.id;
  const aOwner = await prisma.staff.findFirstOrThrow({ where: { businessId: aItem.businessId, role: "OWNER" } });
  const aQr = await prisma.qRCode.upsert({
    where: { inventoryItemId: aItem.id },
    update: {},
    create: {
      businessId: aItem.businessId,
      code: "TA2345ZZ",
      label: `Item label · ${aItem.sku}`,
      targetType: "PRODUCT",
      targetId: aItem.id,
      inventoryItemId: aItem.id,
      createdById: aOwner.id,
    },
  });
  aCode = aQr.code;
  aLabelQrId = aQr.id;
});

test.afterAll(async () => {
  await removeBusinessB();
  await prisma.$disconnect();
});

async function loginAsBusinessBOwner(page: import("@playwright/test").Page) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', B.ownerEmail);
  await page.fill('input[name="password"]', B.ownerPassword);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
}

test("the database refuses a second label code for the same item", async () => {
  const existing = await prisma.qRCode.findUniqueOrThrow({ where: { inventoryItemId: bItemId } });
  await expect(
    prisma.qRCode.create({
      data: {
        businessId: existing.businessId,
        code: "TB2345YY",
        label: "duplicate",
        targetType: "PRODUCT",
        targetId: bItemId,
        inventoryItemId: bItemId,
        createdById: existing.createdById,
      },
    }),
  ).rejects.toThrow(/Unique constraint/);
});

test("business A cannot load business B's item or template into the label designer", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto(`/inventory/labels?ids=${bItemId}&template=${bTemplateId}`, { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { name: "Print labels" })).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain(B.sku);
  expect(html).not.toContain(B.itemName);
  expect(html).not.toContain(B.templateName);
  expect(html).not.toContain(B.code);
  await expect(page.getByText("1 selected item was not found")).toBeVisible();
  // Nothing printable was produced from the foreign id.
  await expect(page.locator("[data-print-job]")).toHaveCount(0);

  // And B's item still has exactly the one code it started with — A's request created nothing for it.
  expect(await prisma.qRCode.count({ where: { inventoryItemId: bItemId } })).toBe(1);

  // B's item page itself stays a 404 for A (the pre-existing rule the designer relies on).
  const response = await page.goto(`/inventory/${bItemId}`);
  expect(response?.status()).toBe(404);
});

test("business A's templates page and QR Management show nothing of business B, and hide item label codes", async ({ page }) => {
  await loginAs(page, "OWNER");
  await page.goto("/inventory/labels/templates", { waitUntil: "networkidle" });
  expect(await page.content()).not.toContain(B.templateName);

  await page.goto("/qr", { waitUntil: "networkidle" });
  const html = await page.content();
  expect(html).not.toContain(B.sku);
  // System-issued item label codes are not manual codes and are not listed here.
  expect(html).not.toContain("Item label ·");

  // Opening an item label code in the manual-QR editor lands on the item instead.
  await page.goto(`/qr/${aLabelQrId}`, { waitUntil: "networkidle" });
  await expect(page).toHaveURL(new RegExp(`/inventory/${aItemId}$`));
});

test("the public page shows the code's own business to an anonymous visitor, with no price and no internal ids", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto(`/q/${B.code}`, { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { name: B.itemName })).toBeVisible();
  await expect(page.locator("header")).toContainText(B.businessName);
  await expect(page.locator("header")).not.toContainText("Baza Boutique");
  await expect(page.getByText("Open in inventory")).toHaveCount(0);

  const html = await page.content();
  expect(html).not.toContain("987,654"); // selling price: hidden by default
  expect(html).not.toContain("111,111"); // cost price: never
  expect(html).not.toContain("111111");
  expect(html).not.toContain(bItemId);
  await expect(page).toHaveTitle(new RegExp(B.businessName));
});

test("a staff cookie from another business changes nothing on the public page", async ({ page }) => {
  await loginAs(page, "OWNER"); // business A
  await page.goto(`/q/${B.code}`, { waitUntil: "networkidle" });

  // Still B's page (the old behaviour told A's staff the code "isn't active")…
  await expect(page.getByRole("heading", { name: B.itemName })).toBeVisible();
  await expect(page.locator("header")).toContainText(B.businessName);
  // …and A's staff get no route into B's inventory from it.
  await expect(page.getByText("Open in inventory")).toHaveCount(0);
  expect(await page.content()).not.toContain(bItemId);

  // Their own business's code does offer it.
  await page.goto(`/q/${aCode}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Open in inventory" })).toHaveAttribute("href", `/inventory/${aItemId}`);
});

test("'Show price on QR page' is per business", async ({ page, context }) => {
  const b = await prisma.business.findUniqueOrThrow({ where: { slug: B.slug } });
  await prisma.business.update({ where: { id: b.id }, data: { qrShowPrice: true } });
  try {
    await context.clearCookies();
    await page.goto(`/q/${B.code}`, { waitUntil: "networkidle" });
    expect(await page.content()).toContain("987,654");

    // Business A never switched it on, so its page still shows no price.
    const aItem = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: aItemId } });
    await page.goto(`/q/${aCode}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: aItem.name })).toBeVisible();
    expect(await page.content()).not.toContain(new Intl.NumberFormat("en-US").format(aItem.sellingPrice));
  } finally {
    await prisma.business.update({ where: { id: b.id }, data: { qrShowPrice: false } });
  }
});

test("business B's owner sees only business B in the designer, and gets the staff link on their own code only", async ({ page }) => {
  await loginAsBusinessBOwner(page);
  await page.goto(`/inventory/labels?ids=${bItemId},${aItemId}`, { waitUntil: "networkidle" });
  await expect(page.locator("#label-template")).toContainText(B.templateName);
  const html = await page.content();
  expect(html).toContain(B.sku);
  expect(html).not.toContain("DEMO-LS001");
  expect(html).not.toContain("Gem sticker 30"); // A's starter templates

  await page.goto(`/q/${B.code}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Open in inventory" })).toHaveAttribute("href", `/inventory/${bItemId}`);
  await page.goto(`/q/${aCode}`, { waitUntil: "networkidle" });
  await expect(page.getByText("Open in inventory")).toHaveCount(0);
});

test("a retired or unknown code shows the friendly message, never an error page", async ({ page, context }) => {
  await context.clearCookies();
  const unknown = await page.goto("/q/NOSUCH99", { waitUntil: "networkidle" });
  expect(unknown?.status()).toBe(200);
  await expect(page.getByText("This code isn't active")).toBeVisible();

  // Deleting the item leaves its code behind as a tombstone: same message, HTTP 200.
  await prisma.inventoryItem.delete({ where: { id: bItemId } });
  const retired = await page.goto(`/q/${B.code}`, { waitUntil: "networkidle" });
  expect(retired?.status()).toBe(200);
  await expect(page.getByText("This code isn't active")).toBeVisible();
  expect(await page.content()).not.toContain(B.itemName);
});

// Guards the fixture itself: if the demo Owner login ever drifts, every
// "A cannot see B" assertion above would pass for the wrong reason.
test("fixture sanity — the demo Owner is business A and can see its own item", async ({ page }) => {
  expect(DEMO_ACCOUNTS.OWNER.email).not.toBe(B.ownerEmail);
  await loginAs(page, "OWNER");
  await page.goto(`/inventory/labels?ids=${aItemId}`, { waitUntil: "networkidle" });
  expect(await page.content()).toContain("DEMO-LS001");
});
