import fs from "node:fs";
import path from "node:path";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/accounts";
import {
  bringStoneBack,
  APP_PORT,
  CERTS,
  FAKE_KEYS,
  GEMLAB_SUITE_ENABLED,
  SKIP_REASON,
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
 * The GRL certification feature, start to finish, against the fake lab:
 * connect a key → link a certificate (with the mismatch warning and the
 * "already linked" refusal) → send an item for certification → the lab
 * receives and certifies it → the scheduled refresh links the certificate →
 * the lab revokes it → the refresh marks it, takes it off the public pages
 * and tells the Owner. Then the unhappy paths: a key without access, the
 * lab being down, the lab rate-limiting, the lab rejecting the key.
 *
 * Screenshots of every state (desktop 1440 px and mobile 375 px) go to
 * GEMLAB_SCREENSHOT_DIR (default test-results/gemlab).
 */

const SHOTS = process.env.GEMLAB_SCREENSHOT_DIR ?? path.join("test-results", "gemlab");
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 375, height: 812 };

// A dev server compiles pages and actions on first use, so allow more than the default 5 s.
const expect = baseExpect.configure({ timeout: 25_000 });

test.describe.configure({ mode: "serial", timeout: 120_000 });
test.skip(!GEMLAB_SUITE_ENABLED, SKIP_REASON);

let fx: GemLabFixtures;
let page: Page;
/** The certificate the lab issues for the request in this run. */
let issuedNumber = "";
let saleId = "";

async function shot(name: string, target: Page = page) {
  fs.mkdirSync(SHOTS, { recursive: true });
  // The dev-mode toolbar button would sit on top of the page in every picture.
  await target.addStyleTag({ content: "nextjs-portal { display: none !important; }" }).catch(() => {});
  await target.setViewportSize(DESKTOP);
  await target.screenshot({ path: path.join(SHOTS, `${name}-desktop.png`), fullPage: true, animations: "disabled" });
  await target.setViewportSize(MOBILE);
  // The menu becomes a slide-away drawer at this width; let it finish sliding before the picture.
  await target.waitForTimeout(400);
  await target.screenshot({ path: path.join(SHOTS, `${name}-mobile.png`), fullPage: true, animations: "disabled" });
  // Nothing may force sideways scrolling on a phone.
  const overflow = await target.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${name}: horizontal overflow at 375 px`).toBeLessThanOrEqual(1);
  await target.setViewportSize(DESKTOP);
}

const card = () => page.locator("section", { has: page.getByRole("heading", { name: "Lab certificates", exact: true }) });

async function openItem(key: keyof GemLabFixtures["items"]) {
  await page.goto(`/inventory/${fx.items[key].id}`, { waitUntil: "networkidle" });
  await expect(card()).toBeVisible();
}

async function lookUp(number: string) {
  await card().getByLabel("Certificate number").fill(number);
  await card().getByRole("button", { name: "Look up" }).click();
}

const shopUrl = (slug: string, sku = "") => `http://${slug}.localhost:${APP_PORT}/shop${sku ? `/${sku}` : ""}`;
const MARKET_URL = `http://market.localhost:${APP_PORT}/?all=1`;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000); // first login on a dev server compiles the app
  fx = await setupGemLabFixtures();
  await testDb().sale.deleteMany({ where: { invoiceNumber: { startsWith: "GRL-TEST-" } } });
  await fakeLab.reset();
  page = await signedInPage(browser, DEMO_ACCOUNTS.OWNER);
  page.on("dialog", (dialog) => dialog.accept());
});

test.afterAll(async () => {
  await fakeLab.reset().catch(() => {});
  await testDb().sale.deleteMany({ where: { invoiceNumber: { startsWith: "GRL-TEST-" } } });
  await clearGemLabRows(fx.items);
  await page?.context().close();
});

test("Owner connects the lab's key in Settings — a key the lab rejects is not saved", async () => {
  await connectKey(page, "not-a-key-the-lab-knows");
  await expect(page.getByText("The lab didn't recognise that key")).toBeVisible();

  await connectKey(page, FAKE_KEYS.full);
  await expect(page.getByText("Connected to Gem Research Lab Ceylon.", { exact: true })).toBeVisible();
  await expect(page.getByText("What this key can do")).toBeVisible();
  await expect(page.getByText("Look up and link certificates")).toBeVisible();

  // Stored encrypted, never in the clear, and never echoed back into the page.
  const row = await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } });
  expect(row.encryptedApiKey).not.toContain(FAKE_KEYS.full);
  expect(await page.content()).not.toContain(FAKE_KEYS.full);
  await shot("01-settings-connected");
});

test("link an existing certificate: the lab's facts are shown next to the item's before anything is stored", async () => {
  await openItem("link");
  await expect(card().getByText("No lab certificate is linked to this item yet")).toBeVisible();
  await shot("02-item-card-empty");

  // Typed in lower case with stray spaces — staff shouldn't have to be exact about that.
  await lookUp(`  ${CERTS.sapphire.toLowerCase()} `);
  await expect(card().getByText("Is this the same stone?")).toBeVisible();
  await expect(card().getByText(CERTS.sapphire)).toBeVisible();
  await expect(card().getByText("Matches").first()).toBeVisible();
  await expect(card().getByText("Looks different")).toHaveCount(0);
  expect(await testDb().gemLabCertificateLink.count({ where: { inventoryItemId: fx.items.link.id } })).toBe(0);
  await shot("03-item-card-lookup-match");

  await card().getByRole("button", { name: "Link this certificate" }).click();
  await expect(card().getByText(`Certificate ${CERTS.sapphire} is now linked to this item.`)).toBeVisible();
  await expect(card().getByText("Valid", { exact: true })).toBeVisible();
  await expect(card().getByText(/Last checked with the lab/)).toBeVisible();

  const verify = card().getByRole("link", { name: /Verify online/ });
  await expect(verify).toHaveAttribute("href", `https://gemlab.baza-boutique.com/verify/${CERTS.sapphire}`);
  await expect(verify).toHaveAttribute("target", "_blank");
  await expect(verify).toHaveAttribute("rel", "noopener noreferrer");
  await shot("04-item-card-linked");

  const activity = await testDb().staffActivityLog.findFirst({
    where: { businessId: fx.businessA.id, entityId: fx.items.link.id, action: "Linked lab certificate" },
  });
  expect(activity, "linking is recorded in the activity log").not.toBeNull();
});

test("a certificate that doesn't match the item warns, but doesn't block", async () => {
  await openItem("mismatch");
  await lookUp(CERTS.padparadscha); // 1.09 ct cushion vs. an item recorded as 1.5 ct round
  await expect(card().getByText("Looks different").first()).toBeVisible();
  await expect(card().getByText(/don't match the certificate|doesn't match the certificate/)).toBeVisible();
  await shot("05-item-card-lookup-mismatch");

  await card().getByRole("button", { name: "Link it anyway" }).click();
  await expect(card().getByText(`Certificate ${CERTS.padparadscha} is now linked to this item.`)).toBeVisible();
});

test("a certificate already linked to another item can't be linked twice", async () => {
  await openItem("mismatch");
  await lookUp(CERTS.sapphire);
  await expect(card().getByText(/already linked to another item \(GRL-TEST-LINK/)).toBeVisible();
  await expect(card().getByRole("button", { name: /Link this certificate|Link it anyway/ })).toHaveCount(0);
  await shot("06-item-card-already-linked");
  expect(await testDb().gemLabCertificateLink.count({ where: { businessId: fx.businessA.id, certificateNumber: CERTS.sapphire } })).toBe(1);
});

test("what the lab sends is treated as untrusted", async () => {
  await openItem("mismatch");

  // Another laboratory's certificate is simply "not found" — never a hint that it exists.
  await lookUp(CERTS.otherLab);
  await expect(card().getByText(`The lab has no certificate numbered ${CERTS.otherLab}`)).toBeVisible();

  // Not a certificate number at all: refused here, never sent to the lab as a path.
  await lookUp("../../me");
  await expect(card().getByText("That doesn't look like a certificate number")).toBeVisible();

  // Already revoked at the lab: shown, but can't be linked.
  await lookUp(CERTS.revoked);
  await expect(card().getByText("The lab has revoked this certificate, so it can't be linked to an item.")).toBeVisible();
  await expect(card().getByRole("button", { name: /Link this certificate|Link it anyway/ })).toHaveCount(0);

  // HTML in the lab's strings is shown as text, not run.
  let dialogs = 0;
  page.on("dialog", () => dialogs++);
  await lookUp(CERTS.markup);
  await expect(card().getByText('<img src=x onerror="alert(1)">')).toBeVisible();
  expect(await card().locator("img").count()).toBe(0);
  expect(dialogs).toBe(0);

  // A verification link that isn't on the lab's own site (or isn't a web link at all) is dropped.
  for (const number of [CERTS.evilHost, CERTS.scriptUrl]) {
    await lookUp(number);
    await expect(card().getByText("didn't give a usable online verification link")).toBeVisible();
    await card().getByRole("button", { name: /Link this certificate|Link it anyway/ }).click();
    await expect(card().getByText(`Certificate ${number} is now linked to this item.`)).toBeVisible();
    const stored = await testDb().gemLabCertificateLink.findFirstOrThrow({ where: { businessId: fx.businessA.id, certificateNumber: number } });
    expect(stored.verificationUrl).toBeNull();
  }
  expect(await page.locator('a[href*="evil.example"], a[href^="javascript:"]').count()).toBe(0);

  // Unlink asks first (the dialog is accepted by the handler above), then says what happened.
  await card().getByRole("button", { name: `Unlink certificate ${CERTS.scriptUrl}` }).click();
  await expect(card().getByText(`Certificate ${CERTS.scriptUrl} is no longer linked to this item.`)).toBeVisible();
  expect(await testDb().gemLabCertificateLink.count({ where: { businessId: fx.businessA.id, certificateNumber: CERTS.scriptUrl } })).toBe(0);
});

test("send an item to the lab, and cancel while it's still only requested", async () => {
  await openItem("request");
  await card().getByRole("button", { name: "Send to GRL for certification" }).click();
  await expect(card().getByLabel(/Description for the lab/)).toHaveValue(/SKU GRL-TEST-REQUEST/);
  await shot("07-item-card-request-form");
  await card().getByLabel("Notes for the lab (optional)").fill("Needed by Friday");
  await card().getByRole("button", { name: "Send request" }).click();
  await expect(card().getByText("Requested — deliver the stone to the lab")).toBeVisible();

  // The reference shared with the lab is the item's own id: stable, and says nothing about the business.
  const first = await testDb().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items.request.id } });
  expect(first.externalReference).toBe(fx.items.request.id);
  expect(first.status).toBe("REQUESTED");
  await shot("08-item-card-requested");

  await card().getByRole("button", { name: "Cancel request" }).click();
  await expect(card().getByText("Request cancelled.")).toBeVisible();
  expect((await testDb().gemLabSubmission.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("CANCELLED");

  // …and a fresh one can be sent afterwards.
  await card().getByRole("button", { name: "Send to GRL for certification" }).click();
  await card().getByRole("button", { name: "Send request" }).click();
  await expect(card().getByText("Requested — deliver the stone to the lab")).toBeVisible();
});

test("the scheduled refresh follows the request: received, then certified — and links the certificate by itself", async ({ request }) => {
  const row = await testDb().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items.request.id, status: "REQUESTED" } });

  await fakeLab.receive(row.gemlabSubmissionId);
  let cron = await runCron(request);
  expect(cron.status).toBe(200);
  expect(cron.body.ok).toBe(true);
  await openItem("request");
  await expect(card().getByText(/Received by lab · sample S-/)).toBeVisible();
  // Once the lab has the stone, cancelling from here is no longer offered.
  await expect(card().getByRole("button", { name: "Cancel request" })).toHaveCount(0);
  await shot("09-item-card-received");

  await fakeLab.certify(row.gemlabSubmissionId);
  cron = await runCron(request);
  expect(cron.body.ok).toBe(true);

  const link = await testDb().gemLabCertificateLink.findFirstOrThrow({ where: { inventoryItemId: fx.items.request.id } });
  issuedNumber = link.certificateNumber;
  expect(link.linkedByStaffId).toBeNull();
  expect(link.status).toBe("ISSUED");

  await openItem("request");
  await expect(card().getByText(issuedNumber).first()).toBeVisible();
  await expect(card().getByText(/Linked automatically on/)).toBeVisible();
  await expect(card().getByText("Valid", { exact: true })).toBeVisible();
  await shot("10-item-card-certified");

  // A second run changes nothing and links nothing twice.
  cron = await runCron(request);
  expect(cron.body.ok).toBe(true);
  expect(await testDb().gemLabCertificateLink.count({ where: { inventoryItemId: fx.items.request.id } })).toBe(1);

  const told = await testDb().notification.findFirst({
    where: { businessId: fx.businessA.id, type: "CERTIFICATION_UPDATE", link: `/inventory/${fx.items.request.id}` },
  });
  expect(told, "someone is told the item was certified").not.toBeNull();
});

test("the inventory list shows which items are lab certified, and can filter by it", async () => {
  await page.goto("/inventory?q=GRL-TEST", { waitUntil: "networkidle" });
  const rowFor = (sku: string) => page.locator("tr", { has: page.getByRole("link", { name: sku, exact: true }) });
  await expect(rowFor("GRL-TEST-REQUEST").getByText("Lab certified")).toBeVisible();
  await expect(rowFor("GRL-TEST-LINK").getByText("Lab certified")).toBeVisible();
  await expect(rowFor("GRL-TEST-AUTHZ").getByText("Lab certified")).toHaveCount(0);
  await shot("11-inventory-list");

  await page.goto("/inventory?q=GRL-TEST&cert=certified", { waitUntil: "networkidle" });
  await expect(rowFor("GRL-TEST-REQUEST")).toBeVisible();
  await expect(rowFor("GRL-TEST-AUTHZ")).toHaveCount(0);

  await page.goto("/inventory?q=GRL-TEST&cert=none", { waitUntil: "networkidle" });
  await expect(rowFor("GRL-TEST-AUTHZ")).toBeVisible();
  await expect(rowFor("GRL-TEST-REQUEST")).toHaveCount(0);
});

test("the Certification page lists certificates and requests, filters them, and refreshes them all", async () => {
  await page.goto("/certification", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Certification", exact: true })).toBeVisible();
  await expect(page.getByText(issuedNumber, { exact: true })).toBeVisible();
  await expect(page.getByText(CERTS.sapphire, { exact: true })).toBeVisible();
  await shot("12-certification-page");

  await page.getByRole("button", { name: "Refresh all" }).click();
  await expect(page.getByText(/Checked with the lab|checked with the lab a moment ago/)).toBeVisible({ timeout: 20_000 });

  await page.goto(`/certification?q=${encodeURIComponent(issuedNumber)}`, { waitUntil: "networkidle" });
  await expect(page.getByText(issuedNumber, { exact: true })).toBeVisible();
  await expect(page.getByText(CERTS.sapphire, { exact: true })).toHaveCount(0);

  await page.goto("/certification?show=past", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: /Past requests/ })).toBeVisible();
  await expect(page.getByText("Cancelled").first()).toBeVisible();
  await shot("13-certification-page-past-requests");
});

test("the certificate is on the invoice, the storefront item page and the marketplace card", async ({ browser }) => {
  const sale = await testDb().sale.create({
    data: {
      businessId: fx.businessA.id,
      invoiceNumber: `GRL-TEST-${Date.now()}`,
      branchId: fx.businessA.mainBranchId,
      staffId: fx.businessA.ownerId,
      subtotal: 2500,
      total: 2500,
      items: { create: [{ businessId: fx.businessA.id, inventoryItemId: fx.items.request.id, quantity: 1, priceEach: 2500 }] },
    },
  });
  saleId = sale.id;
  await page.goto(`/sales/${saleId}`, { waitUntil: "networkidle" });
  const line = page.locator("tr", { hasText: "GRL-TEST-REQUEST" });
  await expect(line.getByText(issuedNumber, { exact: true })).toBeVisible();
  await expect(line.getByRole("link", { name: /Verify online/ })).toHaveAttribute("rel", "noopener noreferrer");
  await shot("14-invoice");

  // The lab had the stone, so it is off public pages until it is back in the shop.
  await bringStoneBack(page, fx.items.request.id);

  // Public pages: a brand-new, logged-out browser.
  const visitor = await browser.newPage({ viewport: DESKTOP });
  await visitor.goto(shopUrl(fx.businessA.slug, "GRL-TEST-REQUEST"), { waitUntil: "networkidle" });
  await expect(visitor.getByText("Gem Research Lab Ceylon", { exact: true })).toBeVisible();
  await expect(visitor.getByText(issuedNumber)).toBeVisible();
  const verify = visitor.getByRole("link", { name: /Verify this certificate with the lab/ });
  await expect(verify).toHaveAttribute("href", `https://gemlab.baza-boutique.com/verify/${issuedNumber}`);
  await expect(verify).toHaveAttribute("rel", "noopener noreferrer");
  // Number, lab, type and link — and none of the gemmological detail the staff card shows.
  await expect(visitor.getByText("Last checked with the lab")).toHaveCount(0);
  // The label's own "Treatment" is the seller's statement, here none: never filled in from the lab's.
  await expect(visitor.getByText("Not stated")).toBeVisible();
  await expect(visitor.getByText(/indication of heating/i)).toHaveCount(0);
  await shot("15-storefront-item", visitor);

  await visitor.goto(MARKET_URL, { waitUntil: "networkidle" });
  const marketCard = visitor.locator("article", { hasText: fx.items.request.name });
  await expect(marketCard.getByText(issuedNumber, { exact: true })).toBeVisible();
  await expect(marketCard.getByRole("link", { name: /Verify/ })).toHaveAttribute("rel", "noopener noreferrer");
  // No link inside a link.
  expect(await visitor.locator("a a").count()).toBe(0);
  await shot("16-marketplace", visitor);
  await visitor.close();
});

test("the lab revokes the certificate: marked on the item, gone from public pages and invoices, Owner told", async ({ request, browser }) => {
  await fakeLab.revokeCertificate(issuedNumber);
  const cron = await runCron(request);
  expect(cron.body.ok).toBe(true);

  await openItem("request");
  await expect(card().getByText("Revoked", { exact: true })).toBeVisible();
  await expect(card().getByText(/The lab has revoked this certificate/)).toBeVisible();
  await shot("17-item-card-revoked");

  await page.goto("/inventory?q=GRL-TEST-REQUEST", { waitUntil: "networkidle" });
  const table = page.locator("#inventory-table");
  await expect(table.getByText("Certificate needs attention")).toBeVisible();
  await expect(table.getByText("Lab certified")).toHaveCount(0);

  await page.goto("/certification?show=attention", { waitUntil: "networkidle" });
  await expect(page.getByText(issuedNumber, { exact: true })).toBeVisible();
  await shot("18-certification-page-attention");

  await page.goto(`/sales/${saleId}`, { waitUntil: "networkidle" });
  await expect(page.getByText(issuedNumber)).toHaveCount(0);

  const visitor = await browser.newPage({ viewport: DESKTOP });
  await visitor.goto(shopUrl(fx.businessA.slug, "GRL-TEST-REQUEST"), { waitUntil: "networkidle" });
  await expect(visitor.getByRole("heading", { name: fx.items.request.name })).toBeVisible();
  await expect(visitor.getByText(issuedNumber)).toHaveCount(0);
  await expect(visitor.getByText(/Certified by/)).toHaveCount(0);
  await shot("19-storefront-item-after-revocation", visitor);
  await visitor.goto(MARKET_URL, { waitUntil: "networkidle" });
  await expect(visitor.getByText(issuedNumber)).toHaveCount(0);
  await visitor.close();

  const notification = await testDb().notification.findFirst({
    where: { staffId: fx.businessA.ownerId, type: "CERTIFICATION_UPDATE", body: { contains: issuedNumber }, title: { contains: "revoked" } },
  });
  expect(notification, "the Owner has a notification about the revocation").not.toBeNull();

  // Told once, not on every run.
  await runCron(request);
  expect(
    await testDb().notification.count({ where: { staffId: fx.businessA.ownerId, type: "CERTIFICATION_UPDATE", body: { contains: issuedNumber }, title: { contains: "revoked" } } }),
  ).toBe(1);
});

test("a key without the right access degrades in plain words", async () => {
  await connectKey(page, FAKE_KEYS.pingOnly);
  await openItem("authz");
  await expect(card().getByText("This key can't look up certificates — ask the lab for a new key with certificate access.")).toBeVisible();
  await expect(card().getByLabel("Certificate number")).toHaveCount(0);
  await expect(card().getByText("This key can't send certification requests")).toBeVisible();
  await shot("20-item-card-key-without-access");

  await connectKey(page, FAKE_KEYS.certificatesOnly);
  await openItem("authz");
  await expect(card().getByLabel("Certificate number")).toBeVisible();
  await expect(card().getByText("This key can't send certification requests")).toBeVisible();
  await expect(card().getByRole("button", { name: "Send to GRL for certification" })).toHaveCount(0);

  await connectKey(page, FAKE_KEYS.full);
});

test("when the lab is down the item page still works and shows the last known status", async ({ request }) => {
  await fakeLab.failure("down");
  try {
    await openItem("link");
    // Everything else on the page is there, and so is the stored certificate.
    await expect(page.getByRole("heading", { name: fx.items.link.name }).first()).toBeVisible();
    await expect(card().getByText(CERTS.sapphire)).toBeVisible();

    await card().getByRole("button", { name: "Refresh" }).click();
    await expect(card().getByText("Couldn't reach the lab — showing the last known status.").first()).toBeVisible({ timeout: 30_000 });

    await lookUp(CERTS.ruby);
    await expect(card().getByText("Couldn't reach the lab — try again in a moment.")).toBeVisible({ timeout: 30_000 });

    const cron = await runCron(request);
    expect(cron.status).toBe(200);
    expect(cron.body.ok).toBe(false);
    expect(JSON.stringify(cron.body)).toContain("UNREACHABLE");

    await openItem("link");
    await expect(card().getByText(/Couldn't reach the lab — showing the last known status\. \(last tried/)).toBeVisible();
    await shot("21-item-card-lab-unreachable");
  } finally {
    await fakeLab.failure("none");
  }
  // The next good run clears the notice.
  expect((await runCron(request)).body.ok).toBe(true);
  await openItem("link");
  await expect(card().getByText(/last tried/)).toHaveCount(0);
});

test("a rate limit is retried; a persistent one is explained", async () => {
  await openItem("link");
  await fakeLab.failure("rate-limit", { count: 1, retryAfter: 1 });
  await card().getByRole("button", { name: "Refresh" }).click();
  await expect(card().getByText(/Checked with the lab/)).toBeVisible({ timeout: 30_000 });

  await fakeLab.failure("rate-limit", { retryAfter: 1 });
  try {
    await lookUp(CERTS.ruby);
    await expect(card().getByText("The lab is busy right now — try again in a minute.")).toBeVisible({ timeout: 30_000 });
  } finally {
    await fakeLab.failure("none");
  }
});

test("an answer that breaks the contract is refused, not stored", async () => {
  await fakeLab.failure("garbage");
  try {
    await openItem("authz");
    await lookUp(CERTS.ruby);
    await expect(card().getByText(/The lab's answer couldn't be read/)).toBeVisible({ timeout: 30_000 });
    expect(await testDb().gemLabCertificateLink.count({ where: { inventoryItemId: fx.items.authz.id } })).toBe(0);
  } finally {
    await fakeLab.failure("none");
  }
});

test("a key the lab stops accepting flags the connection instead of failing the run", async ({ request }) => {
  await fakeLab.revokeKey(FAKE_KEYS.full);
  const cron = await runCron(request);
  expect(cron.status).toBe(200);
  expect(JSON.stringify(cron.body)).toContain("KEY_REJECTED");
  expect(JSON.stringify(cron.body)).not.toContain(FAKE_KEYS.full);

  await page.goto("/settings", { waitUntil: "networkidle" });
  await expect(page.getByText("Gem Research Lab Ceylon needs attention — it no longer accepts this key")).toBeVisible();
  await shot("22-settings-needs-attention");

  await openItem("link");
  await expect(card().getByText(/The lab no longer accepts this business's key/)).toBeVisible();
  await expect(card().getByText(CERTS.sapphire)).toBeVisible(); // stored copy still shown
  await expect(card().getByRole("button", { name: "Refresh" })).toHaveCount(0);
  await shot("23-item-card-key-rejected");

  const told = await testDb().notification.count({ where: { staffId: fx.businessA.ownerId, type: "CERTIFICATION_UPDATE", link: "/settings" } });
  expect(told).toBe(1);

  // A new key from the lab puts it right.
  await fakeLab.reset();
  await connectKey(page, FAKE_KEYS.full);
  await expect(page.getByText("Connected to Gem Research Lab Ceylon.", { exact: true })).toBeVisible();
});
