import { expect as baseExpect, test, type Browser, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS, DENIED_TEXT, type DemoRole } from "./support/accounts";
import {
  CERTS,
  CRON_TOKEN,
  FAKE_KEYS,
  GEMLAB_SUITE_ENABLED,
  SKIP_REASON,
  TEST_ACCOUNTS,
  callAction,
  clearGemLabRows,
  connectKey,
  fakeLab,
  recordServerActions,
  setupGemLabFixtures,
  signedInPage,
  testDb,
  type GemLabFixtures,
  type RecordedAction,
} from "./support/gemlab";

/**
 * Who may do what with GRL certification — checked on the SERVER, by making
 * each server action's call directly with the session of someone the UI
 * would never show the button to. A hidden button is not access control.
 *
 * How: an Owner performs each action once through the UI while the test
 * records the action's id; the same call is then replayed with other
 * people's sessions. Every refusal is paired with a control — the same
 * direct call succeeding for someone who IS allowed — so a "refused" can't
 * be an artefact of the replay itself. After every refused call the
 * database is checked: nothing may have changed.
 *
 *   look up / link / unlink / request / cancel / refresh one item
 *       → inventory managers (Owner, Admin, Manager, Sales), and only for an
 *         item in their own branch unless they are company-wide
 *   refresh all → Owner, Admin
 *   every one of them → only within the caller's own business
 *   cron route → the CRON_TOKEN, nothing else
 */

const expect = baseExpect.configure({ timeout: 25_000 });
test.describe.configure({ mode: "serial", timeout: 240_000 });
test.skip(!GEMLAB_SUITE_ENABLED, SKIP_REASON);

type ActionName = "lookUp" | "link" | "refreshItem" | "unlink" | "request" | "cancel" | "refreshAll";

let fx: GemLabFixtures;
let browserRef: Browser;
const actions = {} as Record<ActionName, RecordedAction>;
/** Rows on the main-branch item, made through the real actions. */
let mainLinkId = "";
let mainRequestId = "";
/** Rows on the second branch's item, written straight to the database. */
let branchBLinkId = "";
let branchBRequestId = "";

const json = (...args: unknown[]) => JSON.stringify(args);
const pages = new Map<string, Page>();

async function as(account: { email: string; password: string }): Promise<Page> {
  let page = pages.get(account.email);
  if (!page) {
    page = await signedInPage(browserRef, account);
    pages.set(account.email, page);
  }
  return page;
}

/** A fingerprint of every GemLab row of business A — if a refused call changed anything, this changes. */
async function snapshot() {
  const db = testDb();
  const [links, requests] = await Promise.all([
    db.gemLabCertificateLink.findMany({ where: { businessId: fx.businessA.id }, orderBy: { id: "asc" } }),
    db.gemLabSubmission.findMany({ where: { businessId: fx.businessA.id }, orderBy: { id: "asc" } }),
  ]);
  return JSON.stringify({
    links: links.map((l) => [l.id, l.inventoryItemId, l.certificateNumber, l.status, l.lastSyncedAt.toISOString()]),
    requests: requests.map((r) => [r.id, r.inventoryItemId, r.status, r.lastSyncedAt.toISOString()]),
  });
}

/** The six item-level calls, aimed at one item and its link/request rows. */
function itemCalls(itemId: string, linkId: string, requestId: string, requestOnItemId: string) {
  return [
    { name: "look up a certificate", action: actions.lookUp, body: json(itemId, CERTS.padparadscha) },
    { name: "link a certificate", action: actions.link, body: json(itemId, CERTS.padparadscha) },
    { name: "refresh the item", action: actions.refreshItem, body: json(itemId) },
    { name: "unlink a certificate", action: actions.unlink, body: json(linkId) },
    // The recorded form is replayed for another item (one with no open request, so only the permission check can stop it).
    { name: "send a certification request", action: actions.request, body: actions.request.body.split(fx.items.authz.id).join(requestOnItemId) },
    { name: "cancel a request", action: actions.cancel, body: json(requestId) },
  ];
}

async function expectAllRefused(who: string, page: Page, calls: ReturnType<typeof itemCalls>) {
  const before = await snapshot();
  for (const call of calls) {
    const result = await callAction(page, call.action, call.body);
    expect(result.status, `${who} must not be able to ${call.name} (got ${result.status})`).toBe(500);
    expect(result.text, `${who} / ${call.name}: nothing from the lab or the database leaks into the refusal`).not.toMatch(/GRL-2026|certificateNumber|"ok":true/);
  }
  expect(await snapshot(), `${who}: nothing changed in the database`).toBe(before);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(480_000);
  browserRef = browser;
  fx = await setupGemLabFixtures();
  await fakeLab.reset();

  const owner = await as(DEMO_ACCOUNTS.OWNER);
  owner.on("dialog", (dialog) => dialog.accept());
  await connectKey(owner, FAKE_KEYS.full);

  // --- Learn each action's id from one real use by the Owner. ---
  const calls = recordServerActions(owner);
  const card = owner.locator("section", { has: owner.getByRole("heading", { name: "Lab certificates", exact: true }) });
  const lastCall = () => calls.at(-1)!;

  await owner.goto(`/inventory/${fx.items.authz.id}`, { waitUntil: "networkidle" });
  await card.getByLabel("Certificate number").fill(CERTS.ruby);
  await card.getByRole("button", { name: "Look up" }).click();
  await expect(card.getByText("Is this the same stone?")).toBeVisible();
  actions.lookUp = lastCall();

  await card.getByRole("button", { name: /Link this certificate|Link it anyway/ }).click();
  await expect(card.getByText(`Certificate ${CERTS.ruby} is now linked to this item.`)).toBeVisible();
  actions.link = lastCall();

  await card.getByRole("button", { name: "Refresh" }).click();
  await expect(card.getByText(/Checked with the lab/)).toBeVisible();
  actions.refreshItem = lastCall();

  await card.getByRole("button", { name: `Unlink certificate ${CERTS.ruby}` }).click();
  await expect(card.getByText(`Certificate ${CERTS.ruby} is no longer linked to this item.`)).toBeVisible();
  actions.unlink = lastCall();

  await card.getByRole("button", { name: "Send to GRL for certification" }).click();
  await card.getByRole("button", { name: "Send request" }).click();
  await expect(card.getByText("Requested — deliver the stone to the lab")).toBeVisible();
  actions.request = lastCall();

  await card.getByRole("button", { name: "Cancel request" }).click();
  await expect(card.getByText("Request cancelled.")).toBeVisible();
  actions.cancel = lastCall();

  await owner.goto("/certification", { waitUntil: "networkidle" });
  await owner.getByRole("button", { name: "Refresh all" }).click();
  await expect(owner.getByText(/Checked with the lab|checked with the lab a moment ago/)).toBeVisible();
  actions.refreshAll = lastCall();

  const ids = new Set(Object.values(actions).map((a) => a.id));
  expect(ids.size, "seven different actions were recorded").toBe(7);
  expect(actions.request.body, "the recorded request form names the item").toContain(fx.items.authz.id);

  // --- Controls: the same DIRECT calls work for the Owner. They also leave a link and an open request to attack. ---
  const linked = await callAction(owner, actions.link, json(fx.items.authz.id, CERTS.ruby));
  expect(linked.status).toBe(200);
  expect(linked.text).toContain("is now linked to this item");
  mainLinkId = (await testDb().gemLabCertificateLink.findFirstOrThrow({ where: { inventoryItemId: fx.items.authz.id } })).id;

  const requested = await callAction(owner, actions.request, actions.request.body);
  expect(requested.status).toBe(200);
  expect(requested.text).toContain("Request sent");
  mainRequestId = (await testDb().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items.authz.id, status: "REQUESTED" } })).id;

  // --- The second branch's item gets its rows straight from the database (no lab involved in a refusal). ---
  const now = new Date();
  branchBLinkId = (
    await testDb().gemLabCertificateLink.create({
      data: {
        businessId: fx.businessA.id,
        inventoryItemId: fx.items.branchB.id,
        certificateNumber: "GRL-TEST-SEEDED-B",
        type: "GEMSTONE_IDENTIFICATION",
        status: "ISSUED",
        laboratoryName: "Gem Research Lab Ceylon",
        subject: {},
        lastSyncedAt: now,
      },
    })
  ).id;
  branchBRequestId = (
    await testDb().gemLabSubmission.create({
      data: {
        businessId: fx.businessA.id,
        inventoryItemId: fx.items.branchB.id,
        gemlabSubmissionId: "sub_seeded_branch_b",
        laboratoryName: "Gem Research Lab Ceylon",
        externalReference: fx.items.branchB.id,
        status: "REQUESTED",
        itemKind: "GEMSTONE",
        requestedCertificateType: "GEMSTONE_IDENTIFICATION",
        description: "Seeded for access checks",
        requestedByStaffId: fx.businessA.ownerId,
        lastSyncedAt: now,
      },
    })
  ).id;
});

test.afterAll(async () => {
  for (const page of pages.values()) await page.context().close().catch(() => {});
  await clearGemLabRows(fx.items);
  await fakeLab.reset().catch(() => {});
});

for (const role of ["ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as DemoRole[]) {
  test(`${role} can't change certification on any item, by direct call`, async () => {
    const page = await as(DEMO_ACCOUNTS[role]);
    await expectAllRefused(role, page, itemCalls(fx.items.authz.id, mainLinkId, mainRequestId, fx.items.link.id));
  });
}

for (const role of ["MANAGER", "SALES"] as DemoRole[]) {
  test(`${role} can work on their own branch's items but not another branch's`, async () => {
    const page = await as(DEMO_ACCOUNTS[role]);

    // Control: their own branch's item — the direct call goes through.
    const own = await callAction(page, actions.lookUp, json(fx.items.authz.id, CERTS.padparadscha));
    expect(own.status, `${role} may look up a certificate for an item in their own branch`).toBe(200);
    expect(own.text).toContain(CERTS.padparadscha);

    await expectAllRefused(`${role} (other branch's item)`, page, itemCalls(fx.items.branchB.id, branchBLinkId, branchBRequestId, fx.items.branchB.id));
  });
}

test("a manager of the second branch can work on that branch's item but not the main branch's", async () => {
  const page = await as(TEST_ACCOUNTS.branchBManager);

  const own = await callAction(page, actions.lookUp, json(fx.items.branchB.id, CERTS.padparadscha));
  expect(own.status).toBe(200);
  expect(own.text).toContain(CERTS.padparadscha);

  await expectAllRefused("Branch B manager (main branch's item)", page, itemCalls(fx.items.authz.id, mainLinkId, mainRequestId, fx.items.link.id));
});

test("an Admin is company-wide: the other branch's item is theirs to work on too", async () => {
  const page = await as(DEMO_ACCOUNTS.ADMIN);
  const result = await callAction(page, actions.lookUp, json(fx.items.branchB.id, CERTS.padparadscha));
  expect(result.status).toBe(200);
  expect(result.text).toContain(CERTS.padparadscha);
});

test("the Owner of ANOTHER business can't touch this business's items, links or requests", async () => {
  const page = await as(TEST_ACCOUNTS.otherOwner);
  await expectAllRefused("Other business's Owner", page, itemCalls(fx.items.authz.id, mainLinkId, mainRequestId, fx.items.link.id));
  await expectAllRefused("Other business's Owner (branch B rows)", page, itemCalls(fx.items.branchB.id, branchBLinkId, branchBRequestId, fx.items.branchB.id));

  // Their "Refresh all" is about THEIR business only: business A's last-refresh time doesn't move.
  const before = (await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } })).lastRefreshAt?.getTime();
  const result = await callAction(page, actions.refreshAll, json());
  expect(result.status).toBe(200);
  expect(result.text).toContain("No lab is connected for this business yet.");
  const after = (await testDb().gemLabIntegration.findFirstOrThrow({ where: { businessId: fx.businessA.id } })).lastRefreshAt?.getTime();
  expect(after).toBe(before);
});

test('"Refresh all" is Owner/Admin only, by direct call', async () => {
  for (const role of ["MANAGER", "SALES", "ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as DemoRole[]) {
    const page = await as(DEMO_ACCOUNTS[role]);
    const before = await snapshot();
    const result = await callAction(page, actions.refreshAll, json());
    expect(result.status, `${role} must not be able to refresh everything`).toBe(500);
    expect(await snapshot()).toBe(before);
  }
  // Control.
  const admin = await callAction(await as(DEMO_ACCOUNTS.ADMIN), actions.refreshAll, json());
  expect(admin.status).toBe(200);
  expect(admin.text).toMatch(/Checked with the lab|checked with the lab a moment ago/);
});

test("without a session the actions do nothing", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login", { waitUntil: "networkidle" });
  const before = await snapshot();
  for (const call of itemCalls(fx.items.authz.id, mainLinkId, mainRequestId, fx.items.link.id)) {
    const result = await callAction(page, call.action, call.body);
    expect(result.status, `${call.name} without a session`).not.toBe(200);
    expect(result.text).not.toMatch(/GRL-2026|"ok":true/);
  }
  expect(await snapshot()).toBe(before);
  await context.close();
});

test("made-up ids are refused the same way as someone else's", async () => {
  const owner = await as(DEMO_ACCOUNTS.OWNER);
  for (const [action, body] of [
    [actions.lookUp, json("no-such-item", CERTS.padparadscha)],
    [actions.unlink, json("no-such-link")],
    [actions.cancel, json("no-such-request")],
    [actions.unlink, json({ id: mainLinkId })], // not a string at all
    [actions.refreshItem, json(null)],
  ] as const) {
    const result = await callAction(owner, action, body);
    expect(result.status).toBe(500);
  }
  expect(await testDb().gemLabCertificateLink.count({ where: { id: mainLinkId } })).toBe(1);
});

test("who sees what on the page: the card's controls and the Certification page", async () => {
  // Every role can see an item's certificate; only the ones who may change it get the controls.
  for (const role of ["ACCOUNTANT", "CRAFTSMAN", "CREATIVE"] as DemoRole[]) {
    const page = await as(DEMO_ACCOUNTS[role]);
    await page.goto(`/inventory/${fx.items.authz.id}`, { waitUntil: "networkidle" });
    const card = page.locator("section", { has: page.getByRole("heading", { name: "Lab certificates", exact: true }) });
    await expect(card.getByText(CERTS.ruby), `${role} sees the linked certificate`).toBeVisible();
    await expect(card.getByRole("button"), `${role} gets no buttons on the card`).toHaveCount(0);
    await expect(card.getByLabel("Certificate number")).toHaveCount(0);
  }
  const branchB = await as(TEST_ACCOUNTS.branchBManager);
  await branchB.goto(`/inventory/${fx.items.authz.id}`, { waitUntil: "networkidle" });
  const card = branchB.locator("section", { has: branchB.getByRole("heading", { name: "Lab certificates", exact: true }) });
  await expect(card.getByText(CERTS.ruby)).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);

  for (const role of ["CRAFTSMAN", "CREATIVE"] as DemoRole[]) {
    const page = await as(DEMO_ACCOUNTS[role]);
    await page.goto("/certification", { waitUntil: "networkidle" });
    await expect(page.getByText(DENIED_TEXT)).toBeVisible();
    await expect(page.getByText(CERTS.ruby)).toHaveCount(0);
  }
  // Can view, can't refresh everything.
  for (const role of ["MANAGER", "SALES", "ACCOUNTANT"] as DemoRole[]) {
    const page = await as(DEMO_ACCOUNTS[role]);
    await page.goto("/certification", { waitUntil: "networkidle" });
    await expect(page.getByText(CERTS.ruby, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh all" })).toHaveCount(0);
  }
});

test("the cron route answers only to the cron token", async ({ request }) => {
  expect((await request.get("/api/cron/gemlab-refresh")).status()).toBe(403);
  expect((await request.get("/api/cron/gemlab-refresh?token=wrong")).status()).toBe(403);
  expect((await request.get("/api/cron/gemlab-refresh?token=")).status()).toBe(403);

  // A signed-in Owner without the token gets nowhere either.
  const owner = await as(DEMO_ACCOUNTS.OWNER);
  expect((await owner.request.get("/api/cron/gemlab-refresh")).status()).toBe(403);

  const ok = await request.get(`/api/cron/gemlab-refresh?token=${encodeURIComponent(CRON_TOKEN)}`);
  expect(ok.status()).toBe(200);
  const text = await ok.text();
  // Outcomes by business id only: no key, no certificate numbers, no item names.
  expect(text).not.toContain(FAKE_KEYS.full);
  expect(text).not.toMatch(/GRL-2026|GRL-TEST/);
});
