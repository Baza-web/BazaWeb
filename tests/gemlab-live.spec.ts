import { expect as baseExpect, test, type Page } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/accounts";
import {
  APP_PORT,
  CRON_TOKEN,
  clearGemLabRows,
  connectKey,
  runCron,
  setupGemLabFixtures,
  signedInPage,
  testDb,
  type GemLabFixtures,
} from "./support/gemlab";

/**
 * The same journey as gemlab-e2e, but against a REAL GemLab server instead
 * of the fake one: the lab issues a key, the shop sends a stone, the lab
 * receives it and issues a certificate, the shop picks it up by itself, and
 * when the lab withdraws the certificate the shop stops showing it.
 *
 * It writes to that lab, so it only runs against a lab on this machine:
 *
 *   lab:   PUBLIC_VERIFICATION_BASE_URL=https://gemlab.baza-boutique.com/verify (the shop's public pages
 *          only show a certificate whose verify link is https on the lab's own site)
 *   app:   GEMLAB_API_BASE_URL=http://localhost:4000 TENANT_SUBDOMAIN_SUFFIX=.localhost CRON_TOKEN=<any> \
 *          GEMLAB_VERIFY_HOSTS=gemlab.baza-boutique.com
 *   test:  GEMLAB_LIVE_URL=http://localhost:4000 GEMLAB_LIVE_LAB=<lab slug> \
 *          GEMLAB_LIVE_EMAIL=<lab owner> GEMLAB_LIVE_PASSWORD=<password> CRON_TOKEN=<same> \
 *          npx playwright test tests/gemlab-live.spec.ts --workers=1
 */
const LAB = (process.env.GEMLAB_LIVE_URL ?? "").replace(/\/+$/, "");
const expect = baseExpect.configure({ timeout: 25_000 });

test.describe.configure({ mode: "serial", timeout: 120_000 });
test.skip(!LAB || !CRON_TOKEN, "needs a real GemLab server on this machine — see the top of this file");

let fx: GemLabFixtures;
let page: Page;
let staffToken = "";
let certificateId = "";
let number = "";

async function lab<T = Record<string, unknown>>(path: string, body?: object): Promise<T> {
  const response = await fetch(`${LAB}/api/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(staffToken ? { authorization: `Bearer ${staffToken}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`lab ${path} → ${response.status} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

/** Partners see a request as `sub_<id>`; the lab's own staff screens use the bare id. */
const staffId = (partnerId: string) => partnerId.replace(/^sub_/, "");

const card = () => page.locator("section", { has: page.getByRole("heading", { name: "Lab certificates", exact: true }) });
const openItem = async () => {
  await page.goto(`/inventory/${fx.items.request.id}`, { waitUntil: "networkidle" });
  await expect(card()).toBeVisible();
};
const shopItem = () => `http://${fx.businessA.slug}.localhost:${APP_PORT}/shop/${fx.items.request.sku}`;

test.beforeAll(async ({ browser }) => {
  if (!["localhost", "127.0.0.1"].includes(new URL(LAB).hostname)) throw new Error("GEMLAB_LIVE_URL must be on this machine.");
  fx = await setupGemLabFixtures();
  const login = await lab<{ accessToken: string }>("/auth/login", {
    laboratorySlug: process.env.GEMLAB_LIVE_LAB,
    email: process.env.GEMLAB_LIVE_EMAIL,
    password: process.env.GEMLAB_LIVE_PASSWORD,
  });
  staffToken = login.accessToken;
  page = await signedInPage(browser, DEMO_ACCOUNTS.OWNER);
  page.on("dialog", (dialog) => dialog.accept());
});

test.afterAll(async () => {
  if (fx) {
    await clearGemLabRows(fx.items);
    await testDb().gemLabIntegration.deleteMany({ where: { businessId: fx.businessA.id } });
  }
  await page?.context().close();
});

test("a key issued by the lab connects the shop", async () => {
  const issued = await lab<{ rawKey: string }>("/partner-credentials", { name: `Live test ${Date.now()}` });
  await connectKey(page, issued.rawKey);
  await expect(page.getByText(/^Connected to .+\.$/).first()).toBeVisible();
  // The key is shown once by the lab and must not come back out of the shop.
  expect(await page.content()).not.toContain(issued.rawKey);
});

test("a stone sent from the shop arrives in the lab's queue, and the shop hears it was received", async ({ request }) => {
  await openItem();
  await card().getByRole("button", { name: "Send to GRL for certification" }).click();
  await card().getByRole("button", { name: "Send request" }).click();
  await expect(card().getByText("Requested — deliver the stone to the lab")).toBeVisible();

  const row = await testDb().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items.request.id, status: "REQUESTED" } });
  await lab(`/partner-submissions/${staffId(row.gemlabSubmissionId)}/accept`, {
    recordReceived: true,
    gemstone: { species: "Corundum", variety: "Ruby", weightCarats: 1.52 },
  });
  const cron = await runCron(request);
  expect(cron.body.ok, JSON.stringify(cron.body)).toBe(true);
  await openItem();
  await expect(card().getByText(/Received by lab · sample /)).toBeVisible();
});

test("the issued certificate links itself to the stone and shows to the public", async ({ request, browser }) => {
  const row = await testDb().gemLabSubmission.findFirstOrThrow({ where: { inventoryItemId: fx.items.request.id } });
  const submission = await lab<Record<string, unknown>>(`/partner-submissions/${staffId(row.gemlabSubmissionId)}`);
  const sampleId = (submission.sampleId ?? (submission.sample as { id?: string } | null)?.id) as string;
  const stones = await lab<{ id: string; sampleId: string }[]>("/gemstones");
  const gemstone = stones.find((s) => s.sampleId === sampleId);
  expect(gemstone, "the lab registered the stone from the request").toBeTruthy();

  const draft = await lab<{ id: string }>("/certificates", {
    type: "GEMSTONE_IDENTIFICATION",
    gemstoneId: gemstone!.id,
    data: { species: "Natural corundum", variety: "Ruby" },
  });
  certificateId = draft.id;
  number = (await lab<{ certificateNumber: string }>(`/certificates/${draft.id}/issue`, {})).certificateNumber;

  const cron = await runCron(request);
  expect(cron.body.ok, JSON.stringify(cron.body)).toBe(true);
  await openItem();
  await expect(card().getByText(number).first()).toBeVisible();
  await expect(card().getByText("Valid", { exact: true })).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto(shopItem(), { waitUntil: "networkidle" });
  await expect(visitor.getByText(number)).toBeVisible();
  await visitor.close();
});

test("when the lab withdraws the certificate, the shop stops showing it", async ({ request, browser }) => {
  await lab(`/certificates/${certificateId}/revoke`, { reasonCategory: "ISSUED_IN_ERROR", reason: "Live integration test withdrawal" });
  const cron = await runCron(request);
  expect(cron.body.ok, JSON.stringify(cron.body)).toBe(true);

  const link = await testDb().gemLabCertificateLink.findFirstOrThrow({ where: { certificateNumber: number } });
  expect(link.status).toBe("REVOKED");
  await openItem();
  await expect(card().getByText("Valid", { exact: true })).toHaveCount(0);

  const visitor = await browser.newPage();
  await visitor.goto(shopItem(), { waitUntil: "networkidle" });
  await expect(visitor.getByRole("heading", { name: fx.items.request.name })).toBeVisible();
  await expect(visitor.getByText(number)).toHaveCount(0);
  await visitor.close();
});
