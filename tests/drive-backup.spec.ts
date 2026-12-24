import crypto from "node:crypto";
import fs from "node:fs";
import { expect as baseExpect, test } from "@playwright/test";
import { testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * The nightly Google Drive backup says so when it fails: an alert for the
 * Owner, a notice on the dashboard, and "Not working" in Settings.
 *
 * Needs the app started with scripts/fake-google-drive.cjs (see there), and
 * FAKE_GOOGLE_DRIVE=1 CRON_TOKEN=<same value> here.
 */
const CRON_TOKEN = process.env.CRON_TOKEN ?? "";
test.skip(!process.env.FAKE_GOOGLE_DRIVE || !CRON_TOKEN, "needs the app started with scripts/fake-google-drive.cjs");

const expect = baseExpect.configure({ timeout: 20_000 });
test.describe.configure({ mode: "serial", timeout: 120_000 });

const db = testDb();
const tw = throwaway("drive-backup-test", db);
type Made = Awaited<ReturnType<typeof tw.makeBusiness>>;
let a: Made;
let b: Made;

/** Same as src/lib/tokenCrypto.ts, which can only be loaded inside the app. */
function encrypted(text: string) {
  const secret = process.env.AUTH_SECRET ?? fs.readFileSync(".env", "utf8").match(/^AUTH_SECRET="?([^"\n]*)"?/m)![1];
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", crypto.createHash("sha256").update(secret).digest(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(".");
}

const longAgo = new Date(Date.now() - 30 * 86_400_000);
async function connect(business: Made, googleAnswer: string) {
  const data = { encryptedRefreshToken: encrypted(googleAnswer), googleEmail: "backup@example.com", driveFolderId: "folder", connectedByStaffId: business.staff.OWNER, connectedAt: longAgo };
  await db.googleDriveConnection.upsert({ where: { id: business.id }, create: { id: business.id, businessId: business.id, ...data }, update: data });
}
const record = (business: Made) => db.googleDriveConnection.findUniqueOrThrow({ where: { id: business.id } });
const alerts = (business: Made) => db.notification.findMany({ where: { businessId: business.id }, include: { staff: true } });

test.beforeAll(async () => {
  await tw.removeAll();
  a = await tw.makeBusiness("a", ["OWNER", "ADMIN", "SALES"], { name: "Backup Test A" });
  b = await tw.makeBusiness("b", ["OWNER"], { name: "Backup Test B" });
});
test.afterAll(() => tw.removeAll());

test("a wrong or missing token runs nothing", async ({ request }) => {
  await connect(a, "revoked");
  expect((await request.get("/api/cron/drive-backup")).status()).toBe(403);
  expect((await request.get("/api/cron/drive-backup?token=wrong")).status()).toBe(403);
  expect((await record(a)).lastBackupAttemptAt).toBeNull();
});

test("a failed backup alerts that Owner once a day, and no other person or business", async ({ request }) => {
  await connect(a, "revoked");
  await connect(b, "good");
  for (let i = 0; i < 2; i++) expect((await request.get(`/api/cron/drive-backup?token=${CRON_TOKEN}`)).ok()).toBe(true);

  expect(await record(a)).toMatchObject({ lastBackupProblem: "RECONNECT", lastBackupSuccessAt: null });
  const sent = await alerts(a);
  expect(sent.map((n) => n.staff.role)).toEqual(["OWNER"]);
  expect(sent[0]).toMatchObject({ title: "Google Drive backup is not working", link: "/settings#drive-backup" });
  expect(sent[0].body).not.toContain("invalid_grant");

  const good = await record(b);
  expect(good.lastBackupProblem).toBeNull();
  expect(good.lastBackupSuccessAt).not.toBeNull();
  expect(await alerts(b)).toEqual([]);
});

test("the Owner sees it on the dashboard and in Settings; other roles and businesses do not", async ({ browser }) => {
  const owner = await tw.signIn(browser, "a", "OWNER", 2);
  await owner.goto("/dashboard", { waitUntil: "networkidle" });
  const notice = owner.getByRole("alert").filter({ hasText: "Google Drive backup is not working" });
  await expect(notice).toBeVisible();
  await tw.shot(owner, "1-dashboard");
  await tw.shot(owner, "1-dashboard-phone", 390, 844);
  await notice.getByRole("link", { name: "Open backup settings" }).click();
  await owner.waitForURL(/settings#drive-backup/);
  const card = owner.locator("#drive-backup");
  await expect(card.getByText("Not working")).toBeVisible();
  await expect(card.getByText("none recorded yet")).toBeVisible();
  await expect(card.getByRole("link", { name: "Reconnect Google Drive" })).toHaveAttribute("href", "/api/auth/google/drive/connect");
  await card.scrollIntoViewIfNeeded();
  await tw.shot(owner, "2-settings-not-working");
  await tw.shot(owner, "2-settings-not-working-phone", 390, 844);

  for (const role of ["ADMIN", "SALES"]) {
    const page = await tw.signIn(browser, "a", role);
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByText("Google Drive backup is not working")).toHaveCount(0);
    await page.goto("/settings", { waitUntil: "networkidle" });
    await expect(page.getByText("You don't have access to this page.")).toBeVisible();
    await expect(page.locator("#drive-backup")).toHaveCount(0);
    await page.goto("/api/auth/google/drive/connect");
    expect(new URL(page.url()).pathname).toBe("/dashboard");
  }

  const other = await tw.signIn(browser, "b");
  await other.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(other.getByText("Google Drive backup is not working")).toHaveCount(0);
  await other.goto("/settings", { waitUntil: "networkidle" });
  await expect(other.locator("#drive-backup").getByText("Working", { exact: true })).toBeVisible();
  await tw.shot(other, "3-settings-working");
});

test("a full Drive, a lost line, a job that never ran, and recovery each read correctly", async ({ browser, request }) => {
  const owner = await tw.signIn(browser, "a");
  const card = owner.locator("#drive-backup");
  const run = async (answer: string) => {
    await connect(a, answer);
    await request.get(`/api/cron/drive-backup?token=${CRON_TOKEN}`);
    await owner.goto("/settings", { waitUntil: "networkidle" });
  };

  await run("full");
  await expect(card.getByText("Your Google Drive is full.")).toBeVisible();
  await expect(card.getByRole("link", { name: "Reconnect Google Drive" })).toHaveCount(0);

  await run("offline");
  await expect(card.getByText("The last backup did not go through.")).toBeVisible();

  await run("good");
  await expect(card.getByText("Working", { exact: true })).toBeVisible();
  await expect(card.getByText("none recorded yet")).toHaveCount(0);
  await owner.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(owner.getByText("Google Drive backup is not working")).toHaveCount(0);

  await db.googleDriveConnection.update({ where: { id: a.id }, data: { lastBackupSuccessAt: longAgo } });
  await owner.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(owner.getByRole("alert").filter({ hasText: "No backup has been recorded in the last two days." })).toBeVisible();

  await db.googleDriveConnection.update({ where: { id: a.id }, data: { connectedAt: new Date() } });
  await owner.goto("/settings", { waitUntil: "networkidle" });
  await expect(card.getByText("The first backup runs tonight.")).toBeVisible();
});

test("a connection left from before multi-tenancy runs no second backup, and Disconnect removes it too", async ({ browser, request }) => {
  await connect(a, "good");
  const old = `${a.id}-old`;
  const { id: _id, ...copy } = await record(a);
  await db.googleDriveConnection.create({ data: { ...copy, id: old, driveFolderId: "old-folder", lastBackupAttemptAt: null } });

  const answer = await (await request.get(`/api/cron/drive-backup?token=${CRON_TOKEN}`)).json();
  expect(answer.businesses.filter((row: { businessId: string }) => row.businessId === a.id)).toHaveLength(1);
  expect((await db.googleDriveConnection.findUniqueOrThrow({ where: { id: old } })).lastBackupAttemptAt).toBeNull();

  const owner = await tw.signIn(browser, "a");
  await owner.goto("/settings", { waitUntil: "networkidle" });
  await owner.locator("#drive-backup").getByRole("button", { name: "Disconnect" }).click();
  await expect(owner.locator("#drive-backup").getByText("Not connected yet")).toBeVisible();
  expect(await db.googleDriveConnection.count({ where: { businessId: a.id } })).toBe(0);
  expect(await db.googleDriveConnection.count({ where: { businessId: b.id } })).toBe(1);
});
