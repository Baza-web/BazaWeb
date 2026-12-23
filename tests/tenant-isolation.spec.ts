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
 * tests/tenant-isolation.spec.ts`) because the second business can't be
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

    // Dashboard tiles count only this business's own stones (one in the shop, one with its cutter, one at its lab).
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const tiles = page.locator("section", { hasText: "Where is my stock" }).first();
    await expect(tiles.getByText("4.2 ct", { exact: true })).toBeVisible();
    await expect(tiles.getByText("2 ct", { exact: true })).toBeVisible();
    await expect(tiles.getByText("3 ct", { exact: true })).toBeVisible();
  });
});
