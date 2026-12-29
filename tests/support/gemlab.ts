import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./accounts";

/**
 * Shared set-up for the GemLab (GRL certification) suites:
 *
 *   tests/gemlab-e2e.spec.ts            the whole flow, with screenshots
 *   tests/gemlab-authorization.spec.ts  every action/route as a blocked role,
 *                                       another branch and another business
 *   tests/gemlab-tenant-leak.spec.ts    nothing crosses between businesses
 *   tests/gemlab-several-labs.spec.ts   one business, two labs, kept apart
 *   tests/gemlab-stone-custody.spec.ts  "At lab" while the lab has the stone
 *
 * They need two things the plain RBAC matrix doesn't, so they skip
 * themselves unless GEMLAB_FAKE_URL is set:
 *
 *   1. the fake Partner API running        FAKE_RATE_LIMIT=100000 node scripts/fake-gemlab-partner-api.mjs
 *   2. the app started against it          GEMLAB_API_BASE_URL=http://localhost:4610 \
 *                                          GEMLAB_VERIFY_HOSTS=gemlab.baza-boutique.com \
 *                                          TENANT_SUBDOMAIN_SUFFIX=.localhost GEMFLOW_HOME_HOST=market.localhost \
 *                                          CRON_TOKEN=<any value> npm run dev
 *
 *   GEMLAB_FAKE_URL=http://localhost:4610 CRON_TOKEN=<same value> \
 *     npx playwright test tests/gemlab-*.spec.ts --workers=1
 *
 * --workers=1 because they all share one fake lab and one business's
 * connection. Nothing here is a real credential: the keys only mean
 * something to the fake, and the accounts are local test accounts.
 */

export const FAKE_URL = (process.env.GEMLAB_FAKE_URL ?? "").replace(/\/+$/, "");
/** The port the app under test listens on, for the shop and marketplace addresses (which are not the base URL). */
export const APP_PORT = process.env.GEMLAB_APP_PORT ?? "3000";
export const CRON_TOKEN = process.env.CRON_TOKEN ?? "";
export const GEMLAB_SUITE_ENABLED = Boolean(FAKE_URL && CRON_TOKEN);
export const SKIP_REASON =
  "needs the fake Partner API and an app started against it — set GEMLAB_FAKE_URL and CRON_TOKEN (see tests/support/gemlab.ts)";

/** Keys the fake lab understands (scripts/fake-gemlab-partner-api.mjs). Placeholders, not credentials. */
export const FAKE_KEYS = {
  full: "fake-grl-key-full-access",
  certificatesOnly: "fake-grl-key-certificates-only",
  pingOnly: "fake-grl-key-ping-only",
  secondBusiness: "fake-grl-key-second-business",
  otherLab: "fake-otherlab-key-full-access",
} as const;

/** Certificates the fake starts out with. */
export const CERTS = {
  padparadscha: "GRL-2026-000005", // 1.09 ct cushion — the contract's own sample
  sapphire: "GRL-2026-000006", // 2.01 ct oval blue sapphire
  ruby: "GRL-2026-000007",
  revoked: "GRL-2026-000008",
  evilHost: "GRL-2026-000009", // verification link on a host that isn't the lab's
  scriptUrl: "GRL-2026-000010", // verification link that isn't http(s) at all
  markup: "GRL-2026-000011", // HTML in the subject strings
  otherLab: "OTH-2026-000001", // belongs to a different laboratory → 404 for a GRL key
} as const;

export const TEST_ACCOUNTS = {
  branchBManager: { email: "grl.branchb.manager@example.com", password: "Demo@12345" },
  otherOwner: { email: "grl.other.owner@example.com", password: "Demo@12345-Other" },
};

const OTHER_BUSINESS_ID = "grl-test-other-business";
const BRANCH_B_ID = "grl-test-branch-b";
const OTHER_BRANCH_ID = "grl-test-other-branch";

/** SKUs are globally unique, so every test item has its own. */
const ITEM_SPECS = {
  link: { sku: "GRL-TEST-LINK", name: "Blue sapphire, oval", gemstoneType: "Sapphire", caratWeight: 2.01, cut: "Oval" },
  mismatch: { sku: "GRL-TEST-MISMATCH", name: "Padparadscha sapphire", gemstoneType: "Padparadscha sapphire", caratWeight: 1.5, cut: "Round" },
  request: { sku: "GRL-TEST-REQUEST", name: "Ruby, cushion", gemstoneType: "Ruby", caratWeight: 1.52, cut: "Cushion" },
  authz: { sku: "GRL-TEST-AUTHZ", name: "Spinel for access checks", gemstoneType: "Spinel", caratWeight: 1.1, cut: "Oval" },
  leak: { sku: "GRL-TEST-LEAK", name: "Sapphire for isolation checks", gemstoneType: "Sapphire", caratWeight: 2.01, cut: "Oval" },
  branchB: { sku: "GRL-TEST-BRANCHB", name: "Garnet at the second branch", gemstoneType: "Garnet", caratWeight: 3, cut: "Round" },
  other: { sku: "GRL-TEST-OTHER", name: "Sapphire of the other business", gemstoneType: "Sapphire", caratWeight: 2.01, cut: "Oval" },
} as const;

export type GemLabFixtures = {
  businessA: { id: string; slug: string; mainBranchId: string; ownerId: string };
  businessB: { id: string; slug: string; ownerId: string };
  branchBId: string;
  items: Record<keyof typeof ITEM_SPECS, { id: string; sku: string; name: string }>;
};

let prisma: PrismaClient | null = null;
/** A plain client: no tenant extension, so the tests can look at any business's rows to check what really happened. */
export function testDb(): PrismaClient {
  prisma ??= new PrismaClient();
  return prisma;
}

/**
 * These fixtures create sign-in accounts with passwords written in this
 * file, so they must never be created in a database real people use. They
 * are refused unless the database is on this machine (which is also what
 * CI uses).
 */
function assertLocalDatabase() {
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL ?? readEnvFileDatabaseUrl()).hostname;
  } catch {
    host = "";
  }
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
    throw new Error("GemLab test fixtures only run against a local database (DATABASE_URL host must be localhost).");
  }
}

/** Prisma reads .env by itself; this does the same for the one value the guard above needs. */
function readEnvFileDatabaseUrl(): string {
  try {
    const line = fs
      .readFileSync(path.join(process.cwd(), ".env"), "utf8")
      .split("\n")
      .find((l) => l.startsWith("DATABASE_URL="));
    return (line ?? "").slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
  } catch {
    return "";
  }
}

/**
 * Creates (or finds) a second branch with its own manager, a second business
 * with its own Owner, and a handful of inventory items; then removes every
 * GemLab row left on those items by an earlier run. Idempotent.
 */
export async function setupGemLabFixtures(): Promise<GemLabFixtures> {
  assertLocalDatabase();
  const db = testDb();
  const owner = await db.staff.findFirstOrThrow({ where: { email: DEMO_ACCOUNTS.OWNER.email, role: "OWNER" } });
  const businessA = await db.business.findUniqueOrThrow({ where: { id: owner.businessId } });
  const mainBranchId = owner.branchId ?? (await db.branch.findFirstOrThrow({ where: { businessId: businessA.id } })).id;

  await db.branch.upsert({
    where: { id: BRANCH_B_ID },
    create: { id: BRANCH_B_ID, businessId: businessA.id, name: "GRL Test Branch B" },
    update: {},
  });
  await db.staff.upsert({
    where: { businessId_email: { businessId: businessA.id, email: TEST_ACCOUNTS.branchBManager.email } },
    create: {
      businessId: businessA.id,
      name: "Branch B Manager (test)",
      email: TEST_ACCOUNTS.branchBManager.email,
      passwordHash: await bcrypt.hash(TEST_ACCOUNTS.branchBManager.password, 10),
      role: "MANAGER",
      branchId: BRANCH_B_ID,
    },
    update: { active: true, branchId: BRANCH_B_ID, role: "MANAGER", failedLoginAttempts: 0, lockedUntil: null },
  });

  await db.business.upsert({
    where: { id: OTHER_BUSINESS_ID },
    create: { id: OTHER_BUSINESS_ID, name: "GRL Test Other Business", slug: "grl-test-other", plan: "PRO", grantedFree: true, storefrontEnabled: true },
    update: { active: true, storefrontEnabled: true },
  });
  await db.branch.upsert({
    where: { id: OTHER_BRANCH_ID },
    create: { id: OTHER_BRANCH_ID, businessId: OTHER_BUSINESS_ID, name: "Other Main Branch", isMain: true },
    update: {},
  });
  const otherOwner = await db.staff.upsert({
    where: { businessId_email: { businessId: OTHER_BUSINESS_ID, email: TEST_ACCOUNTS.otherOwner.email } },
    create: {
      businessId: OTHER_BUSINESS_ID,
      name: "Other Business Owner (test)",
      email: TEST_ACCOUNTS.otherOwner.email,
      passwordHash: await bcrypt.hash(TEST_ACCOUNTS.otherOwner.password, 10),
      role: "OWNER",
      branchId: OTHER_BRANCH_ID,
    },
    update: { active: true, failedLoginAttempts: 0, lockedUntil: null },
  });

  const items = {} as GemLabFixtures["items"];
  for (const [key, spec] of Object.entries(ITEM_SPECS) as [keyof typeof ITEM_SPECS, (typeof ITEM_SPECS)[keyof typeof ITEM_SPECS]][]) {
    const businessId = key === "other" ? OTHER_BUSINESS_ID : businessA.id;
    const branchId = key === "other" ? OTHER_BRANCH_ID : key === "branchB" ? BRANCH_B_ID : mainBranchId;
    const data = {
      name: spec.name,
      gemstoneType: spec.gemstoneType,
      caratWeight: spec.caratWeight,
      cut: spec.cut,
      status: "IN_STOCK" as const,
      quantity: 1,
      // Public pages only list items set to Public — the E2E checks the certificate there too.
      visibility: key === "request" || key === "link" || key === "other" ? ("PUBLIC" as const) : ("SHOP" as const),
      businessId,
      branchId,
    };
    const item = await db.inventoryItem.upsert({
      where: { businessId_sku: { businessId, sku: spec.sku } },
      create: { sku: spec.sku, category: "LOOSE_STONE", costPrice: 1000, sellingPrice: 2500, ...data },
      update: data,
    });
    items[key] = { id: item.id, sku: item.sku, name: item.name };
  }

  await clearGemLabRows(items);
  // The other suites expect one lab; only the fake's second one is ever removed here.
  await db.gemLabIntegration.deleteMany({ where: { businessId: businessA.id, OR: [{ laboratoryId: "lab_other" }, { laboratoryId: null }] } });
  // The storefront check needs business A's /shop switched on.
  await db.business.update({ where: { id: businessA.id }, data: { storefrontEnabled: true } });

  return {
    businessA: { id: businessA.id, slug: businessA.slug, mainBranchId, ownerId: owner.id },
    businessB: { id: OTHER_BUSINESS_ID, slug: "grl-test-other", ownerId: otherOwner.id },
    branchBId: BRANCH_B_ID,
    items,
  };
}

/** Removes GemLab rows on the test items only — never anyone's real certificates. */
export async function clearGemLabRows(items: GemLabFixtures["items"]) {
  const db = testDb();
  const ids = Object.values(items).map((item) => item.id);
  await db.gemLabCertificateLink.deleteMany({ where: { inventoryItemId: { in: ids } } });
  await db.gemLabSubmission.deleteMany({ where: { inventoryItemId: { in: ids } } });
  await db.stockMovement.deleteMany({ where: { itemId: { in: ids } } });
  // Only the notifications that point at a test item (or at Settings, for a rejected test key).
  await db.notification.deleteMany({
    where: { type: "CERTIFICATION_UPDATE", OR: [{ link: { in: ids.map((id) => `/inventory/${id}`) } }, { link: "/settings" }] },
  });
}

/* ---------------------------------------------------------------- */
/* The fake lab's control surface                                     */
/* ---------------------------------------------------------------- */

async function control(path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${FAKE_URL}/__control${path}`, {
    method: body === undefined && path === "/state" ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`fake lab control ${path} → ${response.status}`);
  return response.json().catch(() => ({}));
}

export const fakeLab = {
  reset: () => control("/reset", {}),
  state: () => control("/state") as Promise<{ submissions: { id: string; externalReference: string; status: string; certificateNumbers: string[] }[] }>,
  failure: (mode: "none" | "down" | "rate-limit" | "garbage" | "slow", options: { count?: number; retryAfter?: number; delayMs?: number } = {}) =>
    control("/failure", { mode, ...options }),
  receive: (id: string) => control(`/submissions/${id}/receive`, {}),
  certify: (id: string, body: Record<string, unknown> = {}) => control(`/submissions/${id}/certify`, body),
  reject: (id: string, reason: string) => control(`/submissions/${id}/reject`, { reason }),
  revokeCertificate: (number: string) => control(`/certificates/${encodeURIComponent(number)}/revoke`, {}),
  supersedeCertificate: (number: string) => control(`/certificates/${encodeURIComponent(number)}/supersede`, {}),
  withdrawCertificate: (number: string) => control(`/certificates/${encodeURIComponent(number)}/withdraw`, {}),
  revokeKey: (key: string) => control(`/keys/${encodeURIComponent(key)}/revoke`, {}),
};

/* ---------------------------------------------------------------- */
/* Driving the app                                                    */
/* ---------------------------------------------------------------- */

export async function login(page: Page, account: { email: string; password: string }) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', account.email);
  await page.fill('input[name="password"]', account.password);
  await page.click('button[type="submit"]');
  // Generous: on a dev server the first page after login is compiled on demand.
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 120_000 });
  await page.waitForLoadState("networkidle");
}

// Not under test-results/: Playwright empties that at the start of every run.
const AUTH_DIR = process.env.GEMLAB_TEST_AUTH_DIR ?? path.join("node_modules", ".cache", "gemlab-test-auth");
const SESSION_MAX_AGE_MS = 20 * 60 * 1000;

/**
 * A signed-in page for `account`. The sign-in itself happens once per
 * account and is then reused (also by the other GemLab suites in the same
 * run, and by the next run for a few minutes), because the login form limits
 * attempts per network — as it should — and these suites sign in as many
 * different people. The saved session lives under node_modules/.cache/,
 * which is git-ignored.
 */
export async function signedInPage(
  browser: Browser,
  account: { email: string; password: string },
  options: NonNullable<Parameters<Browser["newContext"]>[0]> = {},
): Promise<Page> {
  const file = path.join(AUTH_DIR, `${account.email.replace(/[^a-z0-9]+/gi, "_")}.json`);
  const fresh = fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < SESSION_MAX_AGE_MS;
  if (fresh) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options, storageState: file });
    const page = await context.newPage();
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    if (!new URL(page.url()).pathname.startsWith("/login")) return page;
    await context.close(); // the saved session is no longer accepted — sign in again below
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  await login(page, account);
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  await context.storageState({ path: file });
  return page;
}

/** Pastes a key into Settings → Gem labs: as the first lab, or as the new key of the first one connected. */
export async function connectKey(page: Page, key: string) {
  await page.goto("/settings", { waitUntil: "networkidle" });
  const replace = page.locator("summary", { hasText: "Replace the key" }).first();
  if (await replace.count()) {
    const field = page.getByLabel("New key from the lab").first();
    if (!(await field.isVisible())) await replace.click();
    await field.fill(key);
    await page.getByRole("button", { name: "Save new key" }).first().click();
  } else {
    await page.fill("#gemlab-key", key);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
  }
  await settled(page);
}

/** Settings → Gem labs → Connect another lab. */
export async function connectAnotherLab(page: Page, key: string) {
  await page.goto("/settings", { waitUntil: "networkidle" });
  await page.locator("summary", { hasText: "Connect another lab" }).click();
  await page.fill("#gemlab-key", key);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await settled(page);
}

async function settled(page: Page) {
  await page.waitForURL(/\/settings\?(success|error)=/, { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
}

/** On the item's page: Where is it now → Stone is back. A stone the lab has stays off sale and off public pages until someone does this. */
export async function bringStoneBack(page: Page, itemId: string) {
  await page.goto(`/inventory/${itemId}`, { waitUntil: "networkidle" });
  const now = page.locator('section[aria-labelledby="custody-now"]');
  await now.getByText(/^Stone is back from /).click();
  await now.getByRole("button", { name: "Stone is back", exact: true }).click();
  await now.getByText(/^In the shop/).waitFor();
}

export async function runCron(request: APIRequestContext) {
  const response = await request.get(`/api/cron/gemlab-refresh?token=${encodeURIComponent(CRON_TOKEN)}`);
  return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
}

/* ---------------------------------------------------------------- */
/* Calling a server action directly                                   */
/* ---------------------------------------------------------------- */

export type RecordedAction = { id: string; url: string; body: string; contentType: string };

/**
 * Remembers every server-action call the page makes. A server action is a
 * POST carrying a "next-action" id; recording one made by an allowed user
 * is how the authorization suite learns the id, so it can then make the
 * SAME call with a session that the UI would never show the button to.
 */
export function recordServerActions(page: Page): RecordedAction[] {
  const calls: RecordedAction[] = [];
  page.on("request", (request) => {
    const id = request.headers()["next-action"];
    if (id && request.method() === "POST") {
      calls.push({ id, url: request.url(), body: request.postData() ?? "", contentType: request.headers()["content-type"] ?? "" });
    }
  });
  return calls;
}

/** Makes a server-action call with `page`'s own session cookies, bypassing the UI entirely. */
export async function callAction(page: Page, action: RecordedAction, body: string) {
  // Not the page's own: a page that was only signed in is still blank, and a call
  // from nowhere is refused before anybody looks at who is calling.
  const { origin } = new URL(action.url);
  const response = await page.request.post(action.url, {
    headers: { "next-action": action.id, "content-type": action.contentType, accept: "text/x-component", origin },
    data: body,
    maxRedirects: 0,
  });
  return { status: response.status(), text: await response.text() };
}
