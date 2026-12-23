import { test, expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { loginAs } from "./support/accounts";

/**
 * Cross-tenant leak checks for stone custody: a second business is seeded
 * straight into the database (idempotently), then each side is driven through
 * the real pages to prove it can neither see nor reach the other's stock,
 * movements or jobs. Every tenant-owned custody model/route gets a row here in
 * the SAME commit that introduces it.
 *
 * Needs DATABASE_URL (CI sets it; locally: `DATABASE_URL=… npx playwright test
 * tests/custody-tenant-isolation.spec.ts`) because the second business can't be
 * created through the UI of the first.
 */
const OTHER = {
  slug: "tenant-isolation-check",
  name: "Tenant Isolation Check Ltd",
  email: "owner@tenant-isolation-check.example.com",
  password: "Isolation@12345-Owner",
  sku: "ISO-OTHER-0001",
  itemName: "Other Tenant Emerald 4.20ct",
  movementNote: "OTHER-TENANT-MOVEMENT-NOTE",
  // Recutting (ServiceParty + RecutJob)
  cutterName: "Other Tenant Cutter Works",
  cutSku: "ISO-OTHER-0002",
  cutItemName: "Other Tenant Spinel 2.00ct",
  // Lab trips (ServiceParty kind LAB + LabTrip)
  labName: "Other Tenant Gem Lab",
  labSku: "ISO-OTHER-0003",
  labItemName: "Other Tenant Garnet 3.00ct",
  certificate: "OTHER-CERT-778899",
  // Consignment in (Supplier + ConsignmentIn) and a memo to a buyer (Customer + BrokerMemo)
  supplierName: "Other Tenant Stone Supplier",
  heldSku: "ISO-OTHER-0004",
  heldItemName: "Other Tenant Moonstone 5.50ct",
  buyerName: "Other Tenant Buyer Perera",
  memoSku: "ISO-OTHER-0005",
  memoItemName: "Other Tenant Topaz 6.60ct",
  memoNumber: "MEMO-OTHER-TENANT-01",
  // Price code word of the other business: B=1 R=2 I=3 G=4 H=5 T=6 C=7 O=8 A=9 L=0, so its 900,000 cost reads ALLLLL.
  codeWord: "BRIGHTCOAL",
  codedCost: "ALLLLL",
};

const db = new PrismaClient();
let otherItemId = "";
let demoItemId = "";
let demoSku = "";

async function loginWith(page: Page, email: string, password: string) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("tenant isolation — stone custody", () => {
  test.skip(!process.env.DATABASE_URL, "DATABASE_URL is required to seed the second business");
  test.setTimeout(120_000);

  test.beforeAll(async () => {
    const business =
      (await db.business.findFirst({ where: { slug: OTHER.slug } })) ??
      (await db.business.create({ data: { name: OTHER.name, slug: OTHER.slug } }));
    const branch =
      (await db.branch.findFirst({ where: { businessId: business.id } })) ??
      (await db.branch.create({ data: { name: "Isolation HQ", businessId: business.id } }));
    if (!(await db.staff.findFirst({ where: { businessId: business.id, email: OTHER.email } }))) {
      await db.staff.create({
        data: {
          name: "Isolation Owner",
          email: OTHER.email,
          passwordHash: await bcrypt.hash(OTHER.password, 10),
          role: "OWNER",
          branchId: branch.id,
          businessId: business.id,
        },
      });
    }
    let item = await db.inventoryItem.findUnique({ where: { sku: OTHER.sku } });
    if (!item) {
      item = await db.inventoryItem.create({
        data: {
          businessId: business.id,
          sku: OTHER.sku,
          name: OTHER.itemName,
          category: "LOOSE_STONE",
          gemstoneType: "Emerald",
          caratWeight: 4.2,
          costPrice: 900000,
          sellingPrice: 1500000,
          branchId: branch.id,
        },
      });
      await db.stockMovement.create({
        data: {
          businessId: business.id,
          itemId: item.id,
          type: "OPENING",
          holderType: "SHOP",
          holderBranchId: branch.id,
          quantity: 1,
          caratAfter: 4.2,
          note: OTHER.movementNote,
        },
      });
    }
    otherItemId = item.id;

    // A stone of the other business that is out with ITS cutter on job RC-001.
    if (!(await db.inventoryItem.findUnique({ where: { sku: OTHER.cutSku } }))) {
      const owner = await db.staff.findFirstOrThrow({ where: { businessId: business.id, email: OTHER.email } });
      const cutter = await db.serviceParty.create({ data: { businessId: business.id, kind: "CUTTER", name: OTHER.cutterName } });
      const cutItem = await db.inventoryItem.create({
        data: {
          businessId: business.id,
          sku: OTHER.cutSku,
          name: OTHER.cutItemName,
          category: "LOOSE_STONE",
          gemstoneType: "Spinel",
          caratWeight: 2,
          costPrice: 300000,
          sellingPrice: 500000,
          status: "WITH_CUTTER",
          branchId: branch.id,
        },
      });
      await db.recutJob.create({
        data: { businessId: business.id, jobNumber: "RC-001", itemId: cutItem.id, cutterId: cutter.id, sentAt: new Date(), weightSent: 2, sentById: owner.id },
      });
    }

    // A stone of the other business that is at ITS lab on trip LB-001, plus a closed trip with a certificate number.
    if (!(await db.inventoryItem.findUnique({ where: { sku: OTHER.labSku } }))) {
      const owner = await db.staff.findFirstOrThrow({ where: { businessId: business.id, email: OTHER.email } });
      const lab = await db.serviceParty.create({ data: { businessId: business.id, kind: "LAB", name: OTHER.labName } });
      const labItem = await db.inventoryItem.create({
        data: {
          businessId: business.id,
          sku: OTHER.labSku,
          name: OTHER.labItemName,
          category: "LOOSE_STONE",
          gemstoneType: "Garnet",
          caratWeight: 3,
          costPrice: 100000,
          sellingPrice: 200000,
          status: "AT_LAB",
          branchId: branch.id,
        },
      });
      await db.labTrip.create({
        data: { businessId: business.id, tripNumber: "LB-001", itemId: labItem.id, labId: lab.id, sentAt: new Date(), sentById: owner.id },
      });
      await db.labTrip.create({
        data: {
          businessId: business.id,
          tripNumber: "LB-000",
          itemId: labItem.id,
          labId: lab.id,
          status: "RECEIVED",
          sentAt: new Date(Date.now() - 20 * 86_400_000),
          returnedAt: new Date(Date.now() - 10 * 86_400_000),
          certificateNumber: OTHER.certificate,
          sentById: owner.id,
        },
      });
    }

    // A stone the other business holds on consignment from ITS supplier, and one out on a memo with ITS buyer.
    if (!(await db.inventoryItem.findUnique({ where: { sku: OTHER.heldSku } }))) {
      const owner = await db.staff.findFirstOrThrow({ where: { businessId: business.id, email: OTHER.email } });
      const supplier = await db.supplier.create({ data: { businessId: business.id, name: OTHER.supplierName } });
      const heldItem = await db.inventoryItem.create({
        data: {
          businessId: business.id,
          sku: OTHER.heldSku,
          name: OTHER.heldItemName,
          category: "LOOSE_STONE",
          gemstoneType: "Moonstone",
          caratWeight: 5.5,
          costPrice: 77000,
          sellingPrice: 120000,
          branchId: branch.id,
        },
      });
      await db.consignmentIn.create({
        data: { businessId: business.id, itemId: heldItem.id, supplierId: supplier.id, receivedAt: new Date(), agreedPrice: 77000, createdById: owner.id },
      });
      const buyer = await db.customer.create({ data: { businessId: business.id, name: OTHER.buyerName, branchId: branch.id } });
      const memoItem = await db.inventoryItem.create({
        data: {
          businessId: business.id,
          sku: OTHER.memoSku,
          name: OTHER.memoItemName,
          category: "LOOSE_STONE",
          gemstoneType: "Topaz",
          caratWeight: 6.6,
          costPrice: 50000,
          sellingPrice: 90000,
          quantity: 0,
          status: "CONSIGNMENT",
          branchId: branch.id,
        },
      });
      await db.brokerMemo.create({
        data: {
          businessId: business.id,
          memoNumber: OTHER.memoNumber,
          customerId: buyer.id,
          branchId: branch.id,
          createdById: owner.id,
          items: { create: { businessId: business.id, inventoryItemId: memoItem.id, quantity: 1, valueEach: 90000 } },
        },
      });
    }

    await db.business.update({ where: { id: business.id }, data: { priceCodeWord: OTHER.codeWord } });

    // Any item of the demo business (seeded by `npm run seed:demo`).
    const demo = await db.inventoryItem.findFirstOrThrow({
      where: { businessId: { not: business.id }, sku: { startsWith: "DEMO-" } },
      orderBy: { sku: "asc" },
    });
    demoItemId = demo.id;
    demoSku = demo.sku;
  });

  test.afterAll(async () => {
    await db.$disconnect();
  });

  test("the demo business cannot see or reach the other business's stock", async ({ page }) => {
    await loginAs(page, "OWNER");

    // List: no row of the other tenant on any tab.
    for (const tab of ["shop", "cutters", "labs", "consignment", "transit"]) {
      await page.goto(`/inventory/where?tab=${tab}`, { waitUntil: "networkidle" });
      await expect(page.getByText(OTHER.sku)).toHaveCount(0);
      await expect(page.getByText(OTHER.itemName)).toHaveCount(0);
    }

    // Recutting: neither the other tenant's job, stone nor cutter shows up anywhere.
    for (const path of ["/inventory/recutting", "/inventory/recutting?tab=out&q=ISO-OTHER", "/inventory/directory", "/inventory/where?tab=cutters"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.getByText(OTHER.cutSku)).toHaveCount(0);
      await expect(page.getByText(OTHER.cutItemName)).toHaveCount(0);
      await expect(page.getByText(OTHER.cutterName)).toHaveCount(0);
    }

    // Lab trips: neither the other tenant's trip, stone, lab nor certificate number shows up anywhere.
    for (const path of [
      "/inventory/lab-trips",
      "/inventory/lab-trips?tab=returned",
      `/inventory/lab-trips?tab=returned&q=${OTHER.certificate}`,
      "/inventory/directory?kind=lab",
      "/inventory/where?tab=labs",
    ]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.getByText(OTHER.labSku)).toHaveCount(0);
      await expect(page.getByText(OTHER.labItemName)).toHaveCount(0);
      await expect(page.getByText(OTHER.labName)).toHaveCount(0);
      await expect(page.getByText(OTHER.certificate)).toHaveCount(0);
    }

    // Consignment in and memos to buyers.
    for (const path of ["/inventory/where?tab=held", "/inventory/where?tab=consignment", "/brokers/buyers", "/brokers/buyers?show=all", "/brokers", "/dashboard"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      for (const text of [OTHER.heldSku, OTHER.heldItemName, OTHER.supplierName, OTHER.buyerName, OTHER.memoSku, OTHER.memoItemName, OTHER.memoNumber]) {
        await expect(page.getByText(text)).toHaveCount(0);
      }
    }

    // The price code setting shows this business's own word (or none), never the other business's.
    await page.goto("/inventory/price-code", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Price code", exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(OTHER.codeWord);

    // Scan box: the other tenant's exact stock number must not resolve.
    await page.goto(`/inventory/where?scan=${OTHER.sku}`, { waitUntil: "networkidle" });
    expect(page.url()).not.toContain(otherItemId);
    await expect(page.getByText("No stone has the stock number or label code")).toBeVisible();

    // Direct URL to the other tenant's item (and so its movement timeline): not found.
    const res = await page.goto(`/inventory/${otherItemId}`, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(404);
    await expect(page.getByText(OTHER.movementNote)).toHaveCount(0);
    await expect(page.getByText(OTHER.itemName)).toHaveCount(0);
  });

  test("the other business sees only its own stock and movements", async ({ page }) => {
    await loginWith(page, OTHER.email, OTHER.password);

    await page.goto("/inventory/where", { waitUntil: "networkidle" });
    await expect(page.locator("table").getByText(OTHER.sku)).toBeVisible();
    await expect(page.getByText(/DEMO-/)).toHaveCount(0);

    await page.goto(`/inventory/where?scan=${demoSku}`, { waitUntil: "networkidle" });
    expect(page.url()).not.toContain(demoItemId);

    const res = await page.goto(`/inventory/${demoItemId}`, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(404);

    await page.goto(`/inventory/${otherItemId}`, { waitUntil: "networkidle" });
    await expect(page.getByText(OTHER.movementNote)).toBeVisible();
    // Its cost is coded with its own word.
    await expect(page.getByText(OTHER.codedCost, { exact: true })).toBeVisible();

    // Its own recut job and cutter are there; nothing of the demo business is.
    await page.goto("/inventory/recutting", { waitUntil: "networkidle" });
    await expect(page.locator("table").getByText(OTHER.cutSku)).toBeVisible();
    await expect(page.locator("table").getByText(OTHER.cutterName)).toBeVisible();
    await expect(page.getByText(/DEMO-/)).toHaveCount(0);
    await page.goto("/inventory/directory", { waitUntil: "networkidle" });
    await expect(page.getByText(OTHER.cutterName).first()).toBeVisible();

    // Same for its lab trips.
    await page.goto("/inventory/lab-trips", { waitUntil: "networkidle" });
    await expect(page.locator("table").getByText(OTHER.labSku)).toBeVisible();
    await expect(page.getByText(/DEMO-/)).toHaveCount(0);
    await page.goto("/inventory/lab-trips?tab=returned", { waitUntil: "networkidle" });
    await expect(page.locator("table").getByText(OTHER.certificate)).toBeVisible();

    // Its own consigned-in stone and its own memo to a buyer are there; nothing of the demo business is.
    await page.goto("/inventory/where?tab=held", { waitUntil: "networkidle" });
    await expect(page.locator("table").getByText(OTHER.heldSku)).toBeVisible();
    await expect(page.locator("table").getByText(OTHER.supplierName)).toBeVisible();
    await expect(page.getByText(/DEMO-|CN-2/)).toHaveCount(0);
    await page.goto("/brokers/buyers", { waitUntil: "networkidle" });
    await expect(page.getByText(OTHER.memoNumber).first()).toBeVisible();
    // The stock number is in the page twice (phone list and desktop table); one of them is shown.
    await expect(page.getByText(OTHER.memoSku).locator("visible=true").first()).toBeVisible();
    await expect(page.getByText(/DEMO-|MM-3/)).toHaveCount(0);

    // Dashboard tiles count only this business's stones: two physically in the shop (4.2 + 5.5 ct, one of them
    // held for its supplier), one with its cutter, one at its lab, one out with its buyer.
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const tiles = page.locator("section", { hasText: "Where is my stock" }).first();
    await expect(tiles.getByText("9.7 ct", { exact: true })).toBeVisible();
    await expect(tiles.getByText("5.5 ct", { exact: true })).toBeVisible();
    await expect(tiles.getByText("6.6 ct", { exact: true })).toBeVisible();
    await expect(tiles.getByText("2 ct", { exact: true })).toBeVisible();
    await expect(tiles.getByText("3 ct", { exact: true })).toBeVisible();
  });
});
