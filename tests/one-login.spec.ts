import crypto from "node:crypto";
import { createServer, type Server } from "node:http";
import bcrypt from "bcryptjs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { codeForStep, stepAt } from "../src/lib/totp";
import { loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";
import { openMenuSection } from "./support/menu";

/**
 * The phone code at sign-in, and one login from here into another system
 * (docs/one-login.md). Needs the app started with CONTENT_ENGINE_URL and with
 * one-login.test@example.com among PLATFORM_SUPERADMIN_EMAILS, and the same
 * CONTENT_ENGINE_URL for the tests: a small stand-in for that system listens there.
 */
const db = testDb();
const EMAIL = "one-login.test@example.com";
const password = `Tw!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
const target = process.env.CONTENT_ENGINE_URL;
const key = `bzk_${crypto.randomBytes(24).toString("base64url")}`;
const otherKey = `bzk_${crypto.randomBytes(24).toString("base64url")}`;
const sha = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
const SYSTEMS = ["content-engine", "slaps"];

test.describe.configure({ mode: "serial" });
test.skip(!target, "CONTENT_ENGINE_URL isn't set");

let staffId = "";
let owner: Page;
let secret = "";
let recovery: string[] = [];
let before: Awaited<ReturnType<typeof db.platformConnection.findMany>> = [];
let system: Server;
let ready = false; // whether the stand-in has "its latest version"
let brought: { code: string; verifier: string } | null = null;
const base = () => process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

async function clean() {
  const staff = await db.staff.findMany({ where: { email: EMAIL }, select: { id: true } });
  await db.staffActivityLog.deleteMany({ where: { staffId: { in: staff.map((s) => s.id) } } });
  await db.staff.deleteMany({ where: { email: EMAIL } });
}

test.beforeAll(async ({ browser }) => {
  await clean();
  before = await db.platformConnection.findMany({ where: { system: { in: SYSTEMS } } });
  await db.platformConnection.deleteMany({ where: { system: { in: SYSTEMS } } });
  const connection = { createdByEmail: EMAIL };
  await db.platformConnection.createMany({ data: [{ system: "content-engine", keyHash: sha(key), ...connection }, { system: "slaps", keyHash: sha(otherKey), ...connection }] });

  const business = await db.business.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const branch = await db.branch.findFirstOrThrow({ where: { businessId: business.id } });
  staffId = (await db.staff.create({ data: { name: "One Login Test", email: EMAIL, passwordHash: await bcrypt.hash(password, 10), role: "OWNER", branchId: branch.id, businessId: business.id } })).id;

  system = createServer((req, res) => {
    const url = new URL(req.url ?? "/", target);
    if (url.pathname === "/owner-sign-in" && ready) {
      const verifier = crypto.randomBytes(32).toString("base64url");
      return res.writeHead(307, { Location: `${base()}/sign-in-to/content-engine?challenge=${sha(verifier)}`, "Set-Cookie": `one_login=${verifier}; HttpOnly; SameSite=Lax; Path=/owner-sign-in` }).end();
    }
    if (url.pathname === "/owner-sign-in/done") brought = { code: url.searchParams.get("code") ?? "", verifier: /one_login=([^;]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "" };
    res.writeHead(ready ? 200 : 404, { "Content-Type": "text/html" }).end("<h1>Stand-in system</h1>");
  });
  await new Promise<void>((done) => system.listen(Number(new URL(target!).port), done));

  owner = await signIn(browser);
  await owner.goto("/platform-admin/clients");
  test.skip(await owner.getByText("You don't have access to this page.").isVisible(), `${EMAIL} isn't a platform admin here (PLATFORM_SUPERADMIN_EMAILS)`);
});
test.afterAll(async () => {
  await new Promise((done) => (system ? system.close(done) : done(null)));
  await db.platformConnection.deleteMany({ where: { system: { in: SYSTEMS } } });
  await db.platformConnection.createMany({ data: before });
  await clean();
  await db.$disconnect();
});

async function signIn(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => u.pathname !== "/login");
  return page;
}
async function typeCode(page: Page, code: string) {
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
}
const signInTo = (page: Page, challenge = sha("x")) => page.request.get(`/sign-in-to/content-engine?challenge=${challenge}`, { maxRedirects: 0 });
const handIn = (page: Page, body: unknown, bearer: string | null = key) =>
  page.request.post("/api/platform/owner-sign-in", { data: body as object, headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });
const shot = async (page: Page, name: string) => void (process.env.SHOTS_DIR && (await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true })));

test("without a phone code there is no one login", async () => {
  await owner.locator("summary", { hasText: "Content Engine" }).click();
  const box = owner.getByLabel(/One login for me/);
  await expect(box).toBeDisabled();
  const answer = await signInTo(owner);
  expect(answer.status()).toBe(303);
  expect(answer.headers().location).toMatch(/\/account\?need=phone-code$/);
});

test("setting up the phone code signs out every other session", async ({ browser }) => {
  const other = await signIn(browser); // no code is asked for yet
  await expect(other).toHaveURL(/\/dashboard/);

  await owner.goto("/account");
  await owner.getByLabel("Your password").fill("not the password");
  await owner.getByRole("button", { name: "Set it up" }).click();
  await expect(owner.getByText("That password isn't right.")).toBeVisible();
  await owner.getByLabel("Your password").fill(password);
  await owner.getByRole("button", { name: "Set it up" }).click();
  await owner.getByText("Neither works?").click();
  secret = (await owner.getByTestId("phone-code-key").innerText()).replace(/\s/g, "");
  expect((await db.staffPhoneCode.findUniqueOrThrow({ where: { staffId } })).encryptedSecret).not.toContain(secret);

  const right = codeForStep(secret, stepAt(Date.now()));
  await owner.getByLabel("6-digit code from your phone").fill(right === "000000" ? "000001" : "000000");
  await owner.getByRole("button", { name: "Switch it on" }).click();
  await expect(owner.getByText("That code isn't right.", { exact: false })).toBeVisible();
  await owner.getByLabel("6-digit code from your phone").fill(codeForStep(secret, stepAt(Date.now())));
  await owner.getByRole("button", { name: "Switch it on" }).click();
  await expect(owner.getByTestId("recovery-codes").getByRole("listitem")).toHaveCount(8);
  recovery = await owner.getByTestId("recovery-codes").getByRole("listitem").allInnerTexts();
  await owner.getByRole("button", { name: "I have saved them" }).click();
  await expect(owner.getByText("8 of 8 recovery codes left.", { exact: false })).toBeVisible();

  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/login$/);
  await other.context().close();
});

test("the password alone no longer lets anyone in", async ({ browser }) => {
  const page = await signIn(browser);
  await expect(page).toHaveURL(/\/login\/code$/);
  await shot(page, "code");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);

  // The half-way cookie under another cookie's name opens nothing.
  const half = (await page.context().cookies()).find((c) => c.name === "baza_pending_code")!;
  await page.context().addCookies([{ ...half, name: "baza_pending_login" }]);
  await page.goto("/login/choose-business");
  await expect(page).toHaveURL(/\/login$/);
  await page.context().addCookies([{ ...half, name: "baza_session" }]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await page.context().clearCookies({ name: "baza_session" });

  await page.goto("/login/code");
  const used = (await db.staffPhoneCode.findUniqueOrThrow({ where: { staffId } })).lastStep;
  await typeCode(page, codeForStep(secret, used)); // the one the set-up used
  await expect(page.getByRole("alert").filter({ hasText: "already used" })).toBeVisible();
  await typeCode(page, codeForStep(secret, Math.max(used, stepAt(Date.now())) + 1));
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().close();
});

test("a recovery code works once, and five wrong codes lock it", async ({ browser }) => {
  const page = await signIn(browser);
  const byPaper = async (page: Page, code: string) => {
    await page.getByText("I don't have my phone").click();
    await page.getByLabel("Recovery code").fill(code);
    await page.getByRole("button", { name: "Use this recovery code" }).click();
  };
  await byPaper(page, recovery[0].toLowerCase());
  await expect(page).toHaveURL(/\/dashboard/);
  await page.context().close();

  const again = await signIn(browser);
  const cookie = (await again.context().cookies()).find((c) => c.name === "baza_pending_code")!;
  expect(cookie.httpOnly).toBe(true);
  const tries = async () => (await db.staffPhoneCode.findUniqueOrThrow({ where: { staffId } })).failedAttempts;
  await byPaper(again, recovery[0]);
  await expect(again.getByRole("alert").filter({ hasText: "isn't right" })).toBeVisible();
  for (let i = 1; i < 5; i++) {
    await expect.poll(tries).toBe(i);
    await again.goto("/login/code");
    await typeCode(again, "abcdef");
  }
  await expect.poll(tries).toBe(5);
  await again.goto("/login/code");
  await byPaper(again, recovery[1]); // now even a right one has to wait
  await expect(again.getByRole("alert").filter({ hasText: "Too many wrong codes" })).toBeVisible();
  await db.staffPhoneCode.update({ where: { staffId }, data: { lockedUntil: null, failedAttempts: 0 } });
  await again.context().close();
});

test("one login goes on only once the other system can do it", async () => {
  await owner.goto("/platform-admin/clients");
  await owner.locator("summary", { hasText: "Content Engine" }).click();
  await owner.getByLabel(/One login for me/).check();
  await owner.getByRole("button", { name: "Save one login" }).click();
  await expect(owner.getByText("isn't ready for this yet", { exact: false })).toBeVisible();
  expect((await signInTo(owner)).headers().location).toMatch(/\/platform-admin\/clients$/);
  ready = true;
  await owner.getByRole("button", { name: "Save one login" }).click();
  await expect(owner.getByText("Saved.")).toBeVisible();
});

test("Sign in in the menu brings the other system a pass that works once", async () => {
  await owner.goto("/dashboard");
  await openMenuSection(owner, "SaaS Business");
  const link = owner.locator(`a[href="${new URL("/owner-sign-in", target).toString()}"]`).first();
  await expect(link).toHaveCount(1);
  await owner.goto((await link.getAttribute("href"))!);
  await expect(owner.getByText("Stand-in system")).toBeVisible();
  expect(owner.url()).toContain("/owner-sign-in/done?code=");
  const pass = brought!;
  expect(await db.oneLoginPass.count({ where: { codeHash: pass.code } })).toBe(0); // kept only as a hash

  expect((await handIn(owner, pass, null)).status()).toBe(401);
  expect((await handIn(owner, pass, `bzk_${"x".repeat(32)}`)).status()).toBe(401);
  expect(await (await handIn(owner, pass, otherKey)).json()).toEqual({ ok: false });
  const both = await Promise.all([handIn(owner, pass), handIn(owner, pass)]);
  const answers = await Promise.all(both.map((r) => r.json()));
  expect(answers.filter((a) => a.ok)).toEqual([{ ok: true, email: EMAIL, name: "One Login Test" }]);
  expect(await (await handIn(owner, pass)).json()).toEqual({ ok: false });
});

test("a stolen, late or cancelled pass opens nothing", async () => {
  const fresh = async () => new URL((await signInTo(owner, sha("mine"))).headers().location).searchParams.get("code")!;
  const stolen = await fresh();
  expect(await (await handIn(owner, { code: stolen, verifier: "theirs" })).json()).toEqual({ ok: false });
  expect(await (await handIn(owner, { code: stolen, verifier: "mine" })).json()).toEqual({ ok: false });

  const late = await fresh();
  await db.oneLoginPass.updateMany({ where: { staffId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect(await (await handIn(owner, { code: late, verifier: "mine" })).json()).toEqual({ ok: false });

  const left = await fresh();
  await db.staff.update({ where: { id: staffId }, data: { active: false } });
  expect(await (await handIn(owner, { code: left, verifier: "mine" })).json()).toEqual({ ok: false });
  await db.staff.update({ where: { id: staffId }, data: { active: true } });
  for (const odd of [null, {}, { code: 1, verifier: [] }, { code: { contains: "" }, verifier: "mine" }]) expect(await (await handIn(owner, odd)).json()).toEqual({ ok: false });
});

test("nobody else gets a pass", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  expect((await signInTo(visitor)).headers().location).toMatch(/\/login$/);
  await visitor.context().close();
  for (const role of ["ADMIN", "SALES"] as const) {
    const page = await (await browser.newContext()).newPage();
    await loginAs(page, role);
    expect((await signInTo(page)).status(), role).toBe(403);
    await page.context().close();
  }
  // Another platform admin, who didn't switch it on.
  const second = await (await browser.newContext()).newPage();
  await loginAs(second, "OWNER");
  const answer = await signInTo(second);
  expect(answer.status() === 403 || !answer.headers().location.startsWith(target!)).toBe(true);
  await second.context().close();
  // No other address can be asked for.
  for (const path of ["trading-lab", "slaps", "nothing"]) expect((await owner.request.get(`/sign-in-to/${path}?challenge=${sha("x")}`, { maxRedirects: 0 })).headers().location).toMatch(/\/dashboard$/);
});

test("switching the phone code off takes one login with it", async () => {
  await owner.goto("/account");
  await owner.getByText("New phone, or switch it off").click();
  const form = owner.locator("form", { has: owner.getByRole("button", { name: "Switch it off" }) });
  await form.getByLabel("Your password").fill(password);
  await form.getByLabel("6-digit code").fill(recovery[2]);
  await form.getByRole("button", { name: "Switch it off" }).click();
  await expect(owner.getByRole("button", { name: "Set it up" })).toBeVisible();
  expect((await db.platformConnection.findUniqueOrThrow({ where: { system: "content-engine" } })).ownerStaffId).toBeNull();
  expect((await signInTo(owner)).headers().location).toMatch(/need=phone-code$/);
});
