import { expect as baseExpect, test, type APIResponse, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { DEMO_ACCOUNTS } from "./support/accounts";
import {
  bringStoneBack,
  APP_PORT,
  CERTS,
  FAKE_KEYS,
  GEMLAB_SUITE_ENABLED,
  SKIP_REASON,
  TEST_ACCOUNTS,
  clearGemLabRows,
  connectKey,
  fakeLab,
  runCron,
  setupGemLabFixtures,
  signedInPage,
  testDb,
  type GemLabFixtures,
} from "./support/gemlab";

/**
 * Two businesses, both customers of the same lab, each with its own key.
 * Nothing about one business's certificates or certification requests may
 * reach the other — not on a page, not in an export, not in a notification,
 * not on a public page, and not through the scheduled refresh.
 *
 * The scheduled refresh matters most: it runs with no signed-in user, so the
 * automatic per-business scoping of the database client isn't there to help
 * and every query has to carry the business itself. The fake lab makes this
 * harder on purpose — it hands EVERY key the requests of the whole lab, so
 * the second business's refresh is shown the first business's requests and
 * has to leave them alone.
 *
 * (Calling one business's actions with another business's session is in
 * tests/gemlab-authorization.spec.ts.)
 */

const expect = baseExpect.configure({ timeout: 25_000 });
test.describe.configure({ mode: "serial", timeout: 240_000 });
test.skip(!GEMLAB_SUITE_ENABLED, SKIP_REASON);

const shopUrl = (slug: string, sku = "") => `http://${slug}.localhost:${APP_PORT}/shop${sku ? `/${sku}` : ""}`;
const MARKET_URL = `http://market.localhost:${APP_PORT}/?all=1`;

let fx: GemLabFixtures;
let ownerA: Page;
let ownerB: Page;
/** The certificate the lab issues for business A's request. */
let issuedForA = "";

const cardOn = (page: Page) => page.locator("section", { has: page.getByRole("heading", { name: "Lab certificates", exact: true }) });

async function link(page: Page, itemId: string, number: string) {
  await page.goto(`/inventory/${itemId}`, { waitUntil: "networkidle" });
  const card = cardOn(page);
  await card.getByLabel("Certificate number").fill(number);
  await card.getByRole("button", { name: "Look up" }).click();
  await expect(card.getByText("Is this the same stone?")).toBeVisible();
  await card.getByRole("button", { name: /Link this certificate|Link it anyway/ }).click();
  await expect(card.getByText(`Certificate ${number} is now linked to this item.`)).toBeVisible();
}

/** Every cell of the downloaded inventory spreadsheet, as one searchable text. */
async function spreadsheetText(response: APIResponse): Promise<string> {
  expect(response.status()).toBe(200);
  const workbook = new ExcelJS.Workbook();
  // exceljs's typings predate Node's generic Buffer type; at runtime this is an ordinary Buffer.
  await workbook.xlsx.load((await response.body()) as never);
  const cells: string[] = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => cells.push(cell.text))));
  return cells.join("\n");
}

const rowsOf = (businessId: string) =>
  Promise.all([
    testDb().gemLabCertificateLink.findMany({ where: { businessId }, orderBy: { certificateNumber: "asc" } }),
    testDb().gemLabSubmission.findMany({ where: { businessId } }),
  ]);

test.beforeAll(async ({ browser }) => {
  test.setTimeout(480_000);
  fx = await setupGemLabFixtures();
  await fakeLab.reset();
  // Both test shops are open to the public for this suite.
  await testDb().business.update({ where: { id: fx.businessB.id }, data: { storefrontEnabled: true } });
  await testDb().inventoryItem.updateMany({
    where: { id: { in: [fx.items.leak.id, fx.items.authz.id, fx.items.other.id] } },
    data: { visibility: "PUBLIC" },
  });

  ownerA = await signedInPage(browser, DEMO_ACCOUNTS.OWNER);
  ownerB = await signedInPage(browser, TEST_ACCOUNTS.otherOwner);
  await connectKey(ownerA, FAKE_KEYS.full);
  await connectKey(ownerB, FAKE_KEYS.secondBusiness);
  await expect(ownerB.getByText("Connected to Gem Research Lab Ceylon.", { exact: true })).toBeVisible();
});

test.afterAll(async () => {
  await ownerA?.context().close().catch(() => {});
  await ownerB?.context().close().catch(() => {});
  await clearGemLabRows(fx.items);
  await testDb().inventoryItem.updateMany({
    where: { id: { in: [fx.items.leak.id, fx.items.authz.id, fx.items.other.id] } },
    data: { visibility: "SHOP" },
  });
  await testDb().gemLabIntegration.deleteMany({ where: { businessId: fx.businessB.id } });
  await fakeLab.reset().catch(() => {});
});

test("each business stores its own key, and neither row holds the key in the clear", async () => {
  const [a, b] = await Promise.all([
    testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } }),
    testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessB.id } }),
  ]);
  expect(a.id).not.toBe(b.id);
  expect(a.encryptedApiKey).not.toBe(b.encryptedApiKey);
  for (const row of [a, b]) {
    expect(row.encryptedApiKey).not.toContain("fake-grl-key");
    expect(row.encryptedApiKey).not.toContain(FAKE_KEYS.full);
    expect(row.encryptedApiKey).not.toContain(FAKE_KEYS.secondBusiness);
  }
});

test("the same certificate number can be linked in each business — as two separate records", async () => {
  await link(ownerA, fx.items.leak.id, CERTS.sapphire);
  await link(ownerB, fx.items.other.id, CERTS.sapphire);

  const rows = await testDb().gemLabCertificateLink.findMany({ where: { certificateNumber: CERTS.sapphire } });
  expect(rows.map((r) => `${r.businessId}:${r.inventoryItemId}`).sort()).toEqual(
    [`${fx.businessA.id}:${fx.items.leak.id}`, `${fx.businessB.id}:${fx.items.other.id}`].sort(),
  );
});

test("the scheduled refresh keeps each business's requests to itself, even when the lab hands them to both", async ({ request }) => {
  // Business A asks for a certificate; the lab receives the stone and certifies it.
  await ownerA.goto(`/inventory/${fx.items.authz.id}`, { waitUntil: "networkidle" });
  const card = cardOn(ownerA);
  await card.getByRole("button", { name: "Send to GRL for certification" }).click();
  await card.getByRole("button", { name: "Send request" }).click();
  await expect(card.getByText("Requested — deliver the stone to the lab")).toBeVisible();

  const remote = (await fakeLab.state()).submissions.find((s) => s.externalReference === fx.items.authz.id);
  expect(remote, "the lab has business A's request").toBeTruthy();
  await fakeLab.receive(remote!.id);
  await fakeLab.certify(remote!.id);
  issuedForA = (await fakeLab.state()).submissions.find((s) => s.id === remote!.id)!.certificateNumbers[0];
  expect(issuedForA).toMatch(/^GRL-/);

  const cron = await runCron(request);
  expect(cron.status).toBe(200);
  expect(cron.body.ok).toBe(true);
  expect((cron.body.businesses as { businessId: string }[]).map((b) => b.businessId).sort()).toEqual([fx.businessA.id, fx.businessB.id].sort());

  // Business A: the request is certified and its certificate linked by itself.
  const [linksA, requestsA] = await rowsOf(fx.businessA.id);
  expect(requestsA.map((r) => [r.inventoryItemId, r.status])).toEqual([[fx.items.authz.id, "CERTIFIED"]]);
  expect(linksA.map((l) => [l.certificateNumber, l.inventoryItemId]).sort()).toEqual(
    [
      [CERTS.sapphire, fx.items.leak.id],
      [issuedForA, fx.items.authz.id],
    ].sort(),
  );

  // Business B was shown the same request by the lab — and has taken nothing from it.
  const [linksB, requestsB] = await rowsOf(fx.businessB.id);
  expect(requestsB, "no request of business A's was copied to business B").toEqual([]);
  expect(linksB.map((l) => [l.certificateNumber, l.inventoryItemId])).toEqual([[CERTS.sapphire, fx.items.other.id]]);
  expect(await testDb().notification.count({ where: { businessId: fx.businessB.id, type: "CERTIFICATION_UPDATE" } })).toBe(0);

  // And no row anywhere points across: a link or request always belongs to the business that owns its item.
  for (const model of ["gemLabCertificateLink", "gemLabSubmission"] as const) {
    const all = await (testDb()[model] as unknown as { findMany: (args: object) => Promise<{ businessId: string; inventoryItem: { businessId: string } }[]> }).findMany({
      where: { inventoryItemId: { in: Object.values(fx.items).map((i) => i.id) } },
      include: { inventoryItem: { select: { businessId: true } } },
    });
    expect(all.length).toBeGreaterThan(0);
    for (const row of all) expect(row.businessId, model).toBe(row.inventoryItem.businessId);
  }
});

test("the other business's Owner sees none of it: Certification page, inventory, item page, export, notifications", async () => {
  const aSkus = [fx.items.leak.sku, fx.items.authz.sku, fx.items.link.sku, fx.items.branchB.sku];

  await ownerB.goto("/certification", { waitUntil: "networkidle" });
  await expect(ownerB.getByText(fx.items.other.sku).first()).toBeVisible();
  await expect(ownerB.getByText(CERTS.sapphire, { exact: true })).toBeVisible();
  const certificationPage = await ownerB.locator("main").innerText();
  for (const sku of aSkus) expect(certificationPage, `/certification must not show ${sku}`).not.toContain(sku);
  expect(certificationPage).not.toContain(issuedForA);
  expect(certificationPage).not.toContain(fx.items.authz.name);

  for (const filter of ["", "?show=requests", "?show=attention", "?show=valid"]) {
    await ownerB.goto(`/certification${filter}`, { waitUntil: "networkidle" });
    const text = await ownerB.locator("main").innerText();
    expect(text, `/certification${filter}`).not.toContain(issuedForA);
    expect(text, `/certification${filter}`).not.toContain(fx.items.authz.sku);
  }

  await ownerB.goto("/inventory?q=GRL-TEST", { waitUntil: "networkidle" });
  const inventory = await ownerB.locator("main").innerText();
  expect(inventory).toContain(fx.items.other.sku);
  for (const sku of aSkus) expect(inventory).not.toContain(sku);

  await ownerB.goto("/inventory?cert=certified", { waitUntil: "networkidle" });
  const certified = await ownerB.locator("main").innerText();
  expect(certified).toContain(fx.items.other.sku);
  for (const sku of aSkus) expect(certified).not.toContain(sku);

  // Guessing the address of business A's item gets a "not found", not the item.
  for (const id of [fx.items.leak.id, fx.items.authz.id]) {
    const response = await ownerB.goto(`/inventory/${id}`, { waitUntil: "networkidle" });
    expect(response!.status()).toBe(404);
    const body = await ownerB.locator("body").innerText();
    expect(body).not.toContain(CERTS.sapphire);
    expect(body).not.toContain(issuedForA);
    expect(body).not.toContain("GRL-TEST-");
  }

  const sheet = await spreadsheetText(await ownerB.request.get("/api/export/inventory"));
  expect(sheet).toContain(fx.items.other.sku);
  expect(sheet).toContain(CERTS.sapphire);
  for (const sku of aSkus) expect(sheet).not.toContain(sku);
  expect(sheet).not.toContain(issuedForA);

  await ownerB.goto("/notifications", { waitUntil: "networkidle" });
  const notifications = await ownerB.locator("main").innerText();
  expect(notifications).not.toContain(issuedForA);
  expect(notifications).not.toContain(fx.items.authz.sku);
});

test("…and the first business's Owner sees none of the second's", async () => {
  await ownerA.goto("/certification", { waitUntil: "networkidle" });
  const text = await ownerA.locator("main").innerText();
  expect(text).toContain(fx.items.leak.sku);
  expect(text).toContain(issuedForA);
  expect(text).not.toContain(fx.items.other.sku);
  expect(text).not.toContain(fx.items.other.name);

  const response = await ownerA.goto(`/inventory/${fx.items.other.id}`, { waitUntil: "networkidle" });
  expect(response!.status()).toBe(404);

  const sheet = await spreadsheetText(await ownerA.request.get("/api/export/inventory?cert=certified"));
  expect(sheet).toContain(fx.items.leak.sku);
  expect(sheet).not.toContain(fx.items.other.sku);
});

test('"Refresh all" by one business leaves the other business\'s records untouched', async () => {
  const before = await rowsOf(fx.businessA.id);
  const beforeB = await rowsOf(fx.businessB.id);
  const stamp = (rows: Awaited<ReturnType<typeof rowsOf>>) => JSON.stringify([rows[0].map((l) => [l.id, l.status, +l.lastSyncedAt]), rows[1].map((r) => [r.id, r.status, +r.lastSyncedAt])]);

  // "Refresh all" does nothing within 30 seconds of the last check (the scheduled one just ran), so move that back.
  await testDb().gemLabIntegration.updateMany({
    where: { businessId: { in: [fx.businessA.id, fx.businessB.id] } },
    data: { lastRefreshAt: new Date(Date.now() - 5 * 60_000) },
  });
  const refreshedA = (await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } })).lastRefreshAt!;

  await ownerB.goto("/certification", { waitUntil: "networkidle" });
  await ownerB.getByRole("button", { name: "Refresh all" }).click();
  await expect(ownerB.getByText(/Checked with the lab — 1 certificate checked/)).toBeVisible();

  const nowA = (await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } })).lastRefreshAt!;
  expect(+nowA, "business A's last-check time didn't move").toBe(+refreshedA);

  expect(stamp(await rowsOf(fx.businessA.id)), "business A's rows were not touched").toBe(stamp(before));
  const afterB = await rowsOf(fx.businessB.id);
  expect(+afterB[0][0].lastSyncedAt, "business B's own row was refreshed").toBeGreaterThan(+beforeB[0][0].lastSyncedAt);
});

test("public pages show each shop its own certificates only", async ({ browser }) => {
  // Business A's stone was at the lab; a stone that is away isn't on public pages.
  await bringStoneBack(ownerA, fx.items.authz.id);
  const visitor = await browser.newPage();

  // Business A's storefront: its own certified item, with its certificate.
  await visitor.goto(shopUrl(fx.businessA.slug, fx.items.leak.sku), { waitUntil: "networkidle" });
  await expect(visitor.getByText(CERTS.sapphire)).toBeVisible();

  // Business B's storefront: its own item with the same certificate number. One certificate is about one
  // stone, so buyers see it in the shop that had it first, and in the other once the first has sold the stone.
  await visitor.goto(shopUrl(fx.businessB.slug, fx.items.other.sku), { waitUntil: "networkidle" });
  await expect(visitor.getByText(CERTS.sapphire)).toHaveCount(0);
  await testDb().inventoryItem.update({ where: { id: fx.items.leak.id }, data: { visibility: "SHOP" } });
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(visitor.getByText(CERTS.sapphire)).toBeVisible();
  // …and business A's items simply don't exist there, even by exact address.
  for (const sku of [fx.items.leak.sku, fx.items.authz.sku]) {
    const response = await visitor.goto(shopUrl(fx.businessB.slug, sku), { waitUntil: "networkidle" });
    expect(response!.status(), `${sku} on the other shop's storefront`).toBe(404);
    expect(await visitor.locator("body").innerText()).not.toContain(issuedForA);
  }
  await visitor.goto(shopUrl(fx.businessB.slug), { waitUntil: "networkidle" });
  const shopB = await visitor.locator("body").innerText();
  expect(shopB).toContain(fx.items.other.name);
  expect(shopB).not.toContain(fx.items.leak.name);
  expect(shopB).not.toContain(fx.items.authz.name);
  expect(shopB).not.toContain(issuedForA);

  // The marketplace lists both shops; each card carries its own shop's certificate and nothing else.
  await visitor.goto(MARKET_URL, { waitUntil: "networkidle" });
  const cardA = visitor.locator("article", { hasText: fx.items.authz.name });
  const cardB = visitor.locator("article", { hasText: fx.items.other.name });
  await expect(cardA.getByText(issuedForA, { exact: true })).toBeVisible();
  await expect(cardB.getByText(CERTS.sapphire, { exact: true })).toBeVisible();
  await expect(cardB.getByText(issuedForA, { exact: true })).toHaveCount(0);
  await visitor.close();
});

test("a revocation reaches both businesses, and each is told about its own item only", async ({ request }) => {
  await fakeLab.revokeCertificate(CERTS.sapphire);
  const cron = await runCron(request);
  expect(cron.body.ok).toBe(true);

  const rows = await testDb().gemLabCertificateLink.findMany({ where: { certificateNumber: CERTS.sapphire } });
  expect(rows.map((r) => r.status)).toEqual(["REVOKED", "REVOKED"]);

  const told = await testDb().notification.findMany({
    where: { type: "CERTIFICATION_UPDATE", body: { contains: CERTS.sapphire }, title: { contains: "revoked" } },
    include: { staff: { select: { businessId: true } } },
  });
  expect(told.some((n) => n.businessId === fx.businessA.id)).toBe(true);
  expect(told.some((n) => n.businessId === fx.businessB.id && n.staffId === fx.businessB.ownerId)).toBe(true);
  for (const n of told) {
    // The notification, the person it goes to and the item it points at are all in one business.
    expect(n.staff.businessId).toBe(n.businessId);
    const own = n.businessId === fx.businessA.id ? fx.items.leak : fx.items.other;
    const foreign = n.businessId === fx.businessA.id ? fx.items.other : fx.items.leak;
    expect(n.link).toBe(`/inventory/${own.id}`);
    expect(`${n.title} ${n.body}`).not.toContain(foreign.sku);
    expect(`${n.title} ${n.body}`).not.toContain(foreign.name);
  }

  // Gone from both public pages.
  const visitor = await ownerA.context().browser()!.newPage();
  for (const [slug, sku] of [
    [fx.businessA.slug, fx.items.leak.sku],
    [fx.businessB.slug, fx.items.other.sku],
  ]) {
    await visitor.goto(shopUrl(slug, sku), { waitUntil: "networkidle" });
    await expect(visitor.getByText(CERTS.sapphire)).toHaveCount(0);
  }
  await visitor.close();
});

test("one business's key being rejected by the lab doesn't stop the other's refresh", async ({ request }) => {
  await fakeLab.revokeKey(FAKE_KEYS.secondBusiness);
  const beforeA = (await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } })).lastRefreshAt!;

  const cron = await runCron(request);
  expect(cron.status, "the run as a whole still answers").toBe(200);
  expect(cron.body.ok).toBe(false);
  const outcomes = Object.fromEntries((cron.body.businesses as { businessId: string; ok: boolean }[]).map((b) => [b.businessId, b.ok]));
  expect(outcomes[fx.businessA.id]).toBe(true);
  expect(outcomes[fx.businessB.id]).toBe(false);
  // Nothing in the answer names a key.
  expect(JSON.stringify(cron.body)).not.toContain("fake-grl-key");

  const a = await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } });
  const b = await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessB.id } });
  expect(a.needsAttention).toBe(false);
  expect(+a.lastRefreshAt!).toBeGreaterThan(+beforeA);
  expect(b.needsAttention).toBe(true);

  // Each Owner is told about their own connection only.
  expect(await testDb().notification.count({ where: { businessId: fx.businessB.id, staffId: fx.businessB.ownerId, type: "CERTIFICATION_UPDATE", link: "/settings" } })).toBe(1);
  expect(await testDb().notification.count({ where: { businessId: fx.businessA.id, type: "CERTIFICATION_UPDATE", link: "/settings" } })).toBe(0);

  // Business A's page is unaffected; business B's says what to do.
  await ownerA.goto("/certification", { waitUntil: "networkidle" });
  await expect(ownerA.getByText(/The lab no longer accepts this business's key/)).toHaveCount(0);
  await ownerB.goto("/certification", { waitUntil: "networkidle" });
  await expect(ownerB.getByText(/The lab no longer accepts this business's key/)).toBeVisible();
});
