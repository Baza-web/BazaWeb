import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { DEMO_ACCOUNTS } from "./support/accounts";
import {
  APP_PORT,
  CERTS,
  FAKE_KEYS,
  GEMLAB_SUITE_ENABLED,
  SKIP_REASON,
  TEST_ACCOUNTS,
  clearGemLabRows,
  connectAnotherLab,
  connectKey,
  fakeLab,
  runCron,
  setupGemLabFixtures,
  signedInPage,
  testDb,
  type GemLabFixtures,
} from "./support/gemlab";

/**
 * One business with TWO labs connected. The rule everything here checks: a
 * lab only ever answers for its own certificates. If it were asked about
 * another lab's it would truthfully say "not mine" — and the ERP would take
 * a perfectly good certificate off the shop.
 */
test.skip(!GEMLAB_SUITE_ENABLED, SKIP_REASON);
test.describe.configure({ mode: "serial" });

const GRL = "Gem Research Lab Ceylon";
const OTHER = "Another Gem Laboratory";
const SHOTS = process.env.GEMLAB_SHOTS_DIR ?? path.join("test-results", "gemlab-several-labs");

let page: Page;
let fx: GemLabFixtures;

const db = () => testDb();
const card = () => page.locator("section", { has: page.getByRole("heading", { name: "Lab certificates", exact: true }) });
const block = (name: string) => page.locator(`section[aria-label="${name}"]`);
const labs = () => db().gemLabIntegration.findMany({ where: { businessId: fx.businessA.id }, orderBy: { connectedAt: "asc" } });
const linkOf = (certificateNumber: string) => db().gemLabCertificateLink.findFirstOrThrow({ where: { businessId: fx.businessA.id, certificateNumber } });

/** The part of the page this suite is about, at desktop and phone width. */
async function shot(name: string, part = page.locator("main")) {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const [suffix, size] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 375, height: 812 }]] as const) {
    await page.setViewportSize(size);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${name} ${suffix}: no sideways scrolling`).toBeLessThanOrEqual(1);
    await page.waitForTimeout(500); // the sidebar slides away when the width changes
    await part.screenshot({ path: path.join(SHOTS, `${name}-${suffix}.png`), style: "header { position: static !important }" });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function openItem(key: keyof GemLabFixtures["items"]) {
  await page.goto(`/inventory/${fx.items[key].id}`, { waitUntil: "networkidle" });
  await expect(card()).toBeVisible();
}

async function link(number: string) {
  await card().getByLabel("Certificate number").fill(number);
  await card().getByRole("button", { name: "Look up" }).click();
  await card().getByRole("button", { name: /Link this certificate|Link it anyway/ }).click();
  await expect(card().getByText(`Certificate ${number} is now linked to this item.`)).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(480_000);
  fx = await setupGemLabFixtures();
  await fakeLab.reset();
  page = await signedInPage(browser, DEMO_ACCOUNTS.OWNER);
  page.on("dialog", (dialog) => dialog.accept());
  await connectKey(page, FAKE_KEYS.full);
});

test.afterAll(async () => {
  await fakeLab.reset().catch(() => {});
  await clearGemLabRows(fx.items);
  await db().gemLabIntegration.deleteMany({ where: { businessId: fx.businessA.id, laboratoryId: "lab_other" } });
  await db().gemLabIntegration.deleteMany({ where: { businessId: fx.businessB.id } });
  await page?.context().close();
});

test("a second lab is added next to the first, and the same lab is never added twice", async () => {
  await connectAnotherLab(page, FAKE_KEYS.otherLab);
  await expect(page.getByText(`Connected to ${OTHER}.`, { exact: true })).toBeVisible();
  await expect(block(GRL).getByText(`Connected to ${GRL}`)).toBeVisible();
  await expect(block(OTHER).getByText(`Connected to ${OTHER}`)).toBeVisible();
  expect((await labs()).map((l) => l.laboratoryId)).toEqual(expect.arrayContaining(["lab_grl", "lab_other"]));

  // The same lab again: it gets the new key, not a second entry.
  await connectAnotherLab(page, FAKE_KEYS.certificatesOnly);
  expect(await labs()).toHaveLength(2);
  await expect(block(GRL).getByText("not included; ask the lab for a new key").first()).toBeVisible();
  await connectAnotherLab(page, FAKE_KEYS.full);
  expect(await labs()).toHaveLength(2);
  await shot("01-settings-two-labs", page.locator("div.card", { has: page.getByRole("heading", { name: "Gem labs" }) }));
});

test("a key for a different lab can't silently take over an existing connection", async () => {
  await page.goto("/settings", { waitUntil: "networkidle" });
  await block(GRL).locator("summary", { hasText: "Replace the key" }).click();
  await block(GRL).getByLabel("New key from the lab").fill(FAKE_KEYS.otherLab);
  await block(GRL).getByRole("button", { name: "Save new key" }).click();
  await expect(page.getByText(`That key belongs to ${OTHER}, not ${GRL}.`)).toBeVisible();
  expect((await labs()).map((l) => l.laboratoryId).sort()).toEqual(["lab_grl", "lab_other"]);
});

test("a certificate is found whichever lab issued it, without asking which", async () => {
  await openItem("link");
  await link(CERTS.sapphire);
  await openItem("request");
  await card().getByLabel("Certificate number").fill(CERTS.otherLab);
  await card().getByRole("button", { name: "Look up" }).click();
  await expect(card().getByText(new RegExp(OTHER)).first()).toBeVisible();
  await link(CERTS.otherLab);

  expect((await linkOf(CERTS.sapphire)).laboratoryId).toBe("lab_grl");
  expect((await linkOf(CERTS.otherLab)).laboratoryId).toBe("lab_other");

  await openItem("authz");
  await card().getByLabel("Certificate number").fill("GRL-1999-000001");
  await card().getByRole("button", { name: "Look up" }).click();
  await expect(card().getByText("None of your labs has a certificate numbered GRL-1999-000001")).toBeVisible();
});

test("a refresh asks each lab only about its own certificates", async ({ request }) => {
  const before = new Date();
  expect((await runCron(request)).body.ok).toBe(true);
  for (const number of [CERTS.sapphire, CERTS.otherLab]) {
    const row = await linkOf(number);
    expect(row.missingAtLabSince, `${number} is not withdrawn by the other lab's "not found"`).toBeNull();
    expect(row.status).toBe("ISSUED");
    expect(row.lastSyncedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
  }
  await openItem("link");
  await card().getByRole("button", { name: "Refresh" }).click();
  await expect(card().getByText("Checked with the lab — nothing has changed.")).toBeVisible();
  expect((await linkOf(CERTS.sapphire)).missingAtLabSince).toBeNull();
});

test("sending a stone: the lab has to be chosen, and the stone goes to that one", async ({ request }) => {
  await openItem("authz");
  await card().getByRole("button", { name: "Send to a lab for certification" }).click();
  await card().getByRole("button", { name: "Send request" }).click();
  // The browser's own "please choose" — nothing was sent.
  expect(await db().gemLabSubmission.count({ where: { inventoryItemId: fx.items.authz.id } })).toBe(0);
  await shot("02-item-choose-lab", card());

  await card().getByLabel(/Which lab\?/).selectOption({ label: OTHER });
  await card().getByRole("button", { name: "Send request" }).click();
  await expect(card().getByText("Requested — deliver the stone to the lab")).toBeVisible();
  const row = await db().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items.authz.id } });
  expect(row).toMatchObject({ laboratoryId: "lab_other", laboratoryName: OTHER });

  await fakeLab.receive(row.gemlabSubmissionId);
  await fakeLab.certify(row.gemlabSubmissionId);
  expect((await runCron(request)).body.ok).toBe(true);
  const issued = await db().gemLabCertificateLink.findFirstOrThrow({ where: { inventoryItemId: fx.items.authz.id } });
  expect(issued.certificateNumber).toMatch(/^OTH-/);
  expect(issued.laboratoryId).toBe("lab_other");
  const told = await db().notification.findMany({ where: { type: "CERTIFICATION_UPDATE", link: `/inventory/${fx.items.authz.id}` } });
  expect(told.some((n) => n.title === `${OTHER} certified your item`)).toBe(true);
  expect(told.some((n) => n.title.includes("GRL")), "GRL's name is not on another lab's news").toBe(false);
});

test("one lab withdrawing a certificate takes only that badge off the shop", async ({ browser, request }) => {
  const visitor = await browser.newPage();
  const shop = `http://${fx.businessA.slug}.localhost:${APP_PORT}/shop`;
  const tile = (name: string) => visitor.locator("article", { hasText: name });
  await visitor.goto(shop, { waitUntil: "networkidle" });
  await expect(tile(fx.items.link.name).getByText(`Certified by a GemLog partner lab: ${GRL}`)).toBeVisible();
  await expect(tile(fx.items.request.name).getByText(/Certified by/), "a certificate of 2.01 ct says nothing about a stone of 1.52 ct").toHaveCount(0);
  await db().inventoryItem.update({ where: { id: fx.items.request.id }, data: { caratWeight: 2.01 } });
  await visitor.goto(shop, { waitUntil: "networkidle" });
  await expect(tile(fx.items.request.name).getByText(`Certified by a GemLog partner lab: ${OTHER}`)).toBeVisible();

  await fakeLab.revokeCertificate(CERTS.otherLab);
  await runCron(request);
  await visitor.goto(shop, { waitUntil: "networkidle" });
  await expect(tile(fx.items.request.name)).toBeVisible();
  await expect(tile(fx.items.request.name).getByText(/Certified by/)).toHaveCount(0);
  await expect(tile(fx.items.link.name).getByText(`Certified by a GemLog partner lab: ${GRL}`)).toBeVisible();
  await visitor.close();
});

test("when one lab's key stops working, the other lab carries on", async ({ request }) => {
  await fakeLab.revokeKey(FAKE_KEYS.otherLab);
  const before = new Date();
  const cron = await runCron(request);
  expect(cron.body.ok).toBe(false);
  expect(JSON.stringify(cron.body)).toContain("KEY_REJECTED");
  expect((await linkOf(CERTS.sapphire)).lastSyncedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());

  await openItem("link");
  await expect(card().getByText(`${OTHER} no longer accepts this business's key`)).toBeVisible();
  await card().getByRole("button", { name: "Refresh" }).click();
  await expect(card().getByText("Checked with the lab — nothing has changed.")).toBeVisible();

  await page.goto("/certification", { waitUntil: "networkidle" });
  await expect(page.getByText(`${OTHER} no longer accepts this business's key`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh all" })).toBeVisible();
  // Each line says whose certificate it is.
  await expect(page.getByRole("listitem").filter({ hasText: CERTS.sapphire })).toContainText("· GRL ·");
  await expect(page.getByRole("listitem").filter({ hasText: CERTS.otherLab })).toContainText(`· ${OTHER} ·`);
  await shot("03-certification-one-lab-paused");
  await page.goto("/settings", { waitUntil: "networkidle" });
  await expect(block(OTHER).getByText(`${OTHER} needs attention — it no longer accepts this key`)).toBeVisible();
  await expect(block(GRL).getByText(`Connected to ${GRL}`)).toBeVisible();
});

test("disconnecting one lab keeps its records and leaves the other alone; reconnecting picks them up", async ({ request }) => {
  await fakeLab.reset();
  await connectAnotherLab(page, FAKE_KEYS.otherLab);
  await openItem("leak");
  await card().getByRole("button", { name: "Send to a lab for certification" }).click();
  await card().getByLabel(/Which lab\?/).selectOption({ label: OTHER });
  await card().getByRole("button", { name: "Send request" }).click();
  await expect(card().getByText("Requested — deliver the stone to the lab")).toBeVisible();

  await page.goto("/settings", { waitUntil: "networkidle" });
  await block(OTHER).getByRole("button", { name: "Disconnect" }).click();
  await expect(block(OTHER)).toHaveCount(0);
  await expect(block(GRL)).toBeVisible();

  const stored = await linkOf(CERTS.otherLab);
  await runCron(request);
  const after = await linkOf(CERTS.otherLab);
  expect(after.missingAtLabSince, "GRL was never asked about it").toBeNull();
  expect(after.lastSyncedAt).toEqual(stored.lastSyncedAt);

  await openItem("leak");
  await card().getByRole("button", { name: "Cancel request" }).click();
  await expect(card().getByText("The lab this went to is no longer connected")).toBeVisible();

  await connectAnotherLab(page, FAKE_KEYS.otherLab);
  await openItem("leak");
  await card().getByRole("button", { name: "Cancel request" }).click();
  await expect(card().getByText("Request cancelled.")).toBeVisible();
  await runCron(request);
  expect((await linkOf(CERTS.otherLab)).lastSyncedAt.getTime()).toBeGreaterThan(stored.lastSyncedAt.getTime());
});

test("a key saved while the lab is down joins the right connection once the lab answers", async ({ request }) => {
  await fakeLab.failure("down");
  await connectAnotherLab(page, FAKE_KEYS.full);
  await fakeLab.failure("none");
  expect(await labs()).toHaveLength(3); // kept: the lab shows a key only once
  await expect(page.getByText("the lab couldn't be reached to check it").first()).toBeVisible();

  await runCron(request);
  const now = await labs();
  expect(now.map((l) => l.laboratoryId).sort()).toEqual(["lab_grl", "lab_other"]);
  expect((await linkOf(CERTS.sapphire)).missingAtLabSince).toBeNull();
});

test("another business can neither send through this business's lab nor touch its connection", async ({ browser }) => {
  const [mine] = await labs();
  const other = await signedInPage(browser, TEST_ACCOUNTS.otherOwner);
  await db().gemLabIntegration.deleteMany({ where: { businessId: fx.businessB.id } });
  await connectKey(other, FAKE_KEYS.secondBusiness);

  // The two places a connection id travels through the browser, each pointed at the first business's.
  await other.goto(`/inventory/${fx.items.other.id}`, { waitUntil: "networkidle" });
  await other.getByRole("button", { name: "Send to GRL for certification" }).click();
  await other.locator('input[name="connectionId"]').evaluate((input: HTMLInputElement, id) => (input.value = id), mine.id);
  await other.getByRole("button", { name: "Send request" }).click();
  await expect(other.getByText("Choose which lab the stone is going to.")).toBeVisible();
  expect(await db().gemLabSubmission.count({ where: { inventoryItemId: fx.items.other.id } })).toBe(0);

  await other.goto("/settings", { waitUntil: "networkidle" });
  await other.locator("summary", { hasText: "Replace the key" }).click();
  await other.locator('input[name="connectionId"]').evaluate((input: HTMLInputElement, id) => (input.value = id), mine.id);
  await other.getByLabel("New key from the lab").fill(FAKE_KEYS.secondBusiness);
  await other.getByRole("button", { name: "Save new key" }).click();
  await expect(other.getByText("That lab is no longer connected")).toBeVisible();
  const still = await db().gemLabIntegration.findUniqueOrThrow({ where: { id: mine.id } });
  expect(still.encryptedApiKey).toBe(mine.encryptedApiKey);
  expect(still.businessId).toBe(fx.businessA.id);
  await other.context().close();
});
