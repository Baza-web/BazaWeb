import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";
import { openMenuSection } from "./support/menu";
import { throwaway } from "./support/throwaway";

/**
 * The platform owner's list of clients: who sees it, what its switches do in
 * GemLog OS, and what the other systems are told. Needs the app started with
 * PLATFORM_SUPERADMIN_EMAILS=<the demo Owner>. Uses the SLAPS connection,
 * which a development database doesn't have.
 */
const db = testDb();
const tw = throwaway("clients-test", db);
const REFUSED = "You don't have access to this page.";
const NAME = `Clients test ${tw.run}`;
const account = (key: string) => `clients-test-${key}-${tw.run}`;
const system = "slaps";

test.describe.configure({ mode: "serial" });
let owner: Page;
let shop: Awaited<ReturnType<typeof tw.makeBusiness>>;
let key = "";

async function clean() {
  await db.clientAccess.deleteMany({ where: { account: { startsWith: "clients-test-" } } });
  await db.platformClient.deleteMany({ where: { name: { startsWith: "Clients test " } } });
  await db.platformConnection.deleteMany({ where: { system } });
  await tw.removeAll();
}
test.beforeAll(async ({ browser }) => {
  await clean();
  shop = await tw.makeBusiness("shop", ["OWNER", "SALES"], { name: `${NAME} shop` });
  await db.platformClient.create({ data: { name: `${NAME} shop`, businessId: shop.id } });
  owner = await (await browser.newContext()).newPage();
  await loginAs(owner, "OWNER");
  await owner.goto("/platform-admin/clients");
  test.skip(await owner.getByText(REFUSED).isVisible(), "the demo Owner isn't a platform admin here (PLATFORM_SUPERADMIN_EMAILS)");
});
test.afterAll(clean);

const ask = (request: APIRequestContext, name: string, bearer = key) =>
  request.post("/api/platform/access", { headers: { Authorization: `Bearer ${bearer}` }, data: { account: name, name: `Name of ${name}` } });
const allowed = async (request: APIRequestContext, name: string) => (await (await ask(request, name)).json()).allowed;
const open = async (name: string) => {
  await owner.goto(`/platform-admin/clients?q=${encodeURIComponent(name)}`, { waitUntil: "networkidle" });
  await owner.locator("a", { hasText: name }).first().click();
  await expect(owner.getByRole("heading", { level: 1, name })).toBeVisible();
};
const save = async () => {
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("Saved.")).toBeVisible();
};

test("it is in the owner's menu; another business's Owner and staff are refused", async ({ browser }) => {
  await owner.goto("/dashboard", { waitUntil: "networkidle" });
  await openMenuSection(owner, "SaaS Business");
  await owner.locator("#sidebar-saas").getByRole("link", { name: "Clients", exact: true }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();

  const client = await db.platformClient.findFirstOrThrow({ where: { businessId: shop.id } });
  for (const role of ["OWNER", "SALES"]) {
    const page = await tw.signIn(browser, "shop", role);
    for (const path of ["/platform-admin/clients", `/platform-admin/clients/${client.id}`]) {
      await page.goto(path);
      await expect(page.getByText(REFUSED), `${role} ${path}`).toBeVisible();
      await expect(page.getByText(NAME)).toHaveCount(0);
    }
  }
  const nobody = await (await browser.newContext()).newPage();
  await nobody.goto(`/platform-admin/clients/${client.id}`);
  await expect(nobody).toHaveURL(/\/login/);

  // The owner's open page, sent with the shop owner's sign-in: refused on the action itself.
  const page = await (await browser.newContext({ storageState: await owner.context().storageState() })).newPage();
  await page.goto(`/platform-admin/clients/${client.id}`, { waitUntil: "networkidle" });
  const theirs = await (await tw.signIn(browser, "shop", "OWNER")).context().cookies();
  await page.context().clearCookies();
  await page.context().addCookies(theirs);
  await page.getByLabel("GemLog OS").uncheck();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "didn't go through" })).toBeVisible();
  expect((await db.business.findUniqueOrThrow({ where: { id: shop.id } })).active).toBe(true);
});

test("switching GemLog OS off stops people at once, signed in or not; on again lets them back", async ({ browser }) => {
  const seller = await tw.signIn(browser, "shop", "SALES");
  await seller.goto("/dashboard");
  await expect(seller).toHaveURL(/dashboard/);

  await open(`${NAME} shop`);
  await tw.shot(owner, "client-phone", 390, 844);
  await owner.getByLabel("GemLog OS").uncheck();
  await save();

  await seller.goto("/inventory");
  await expect(seller).toHaveURL(/\/login\?error=/);
  await expect(seller.getByText(`${NAME} shop can't use GemLog OS at the moment.`)).toBeVisible();
  await expect(seller.getByRole("link", { name: /help/i })).toBeVisible();
  await tw.shot(seller, "client-off-phone", 390, 844);

  const { email } = await db.staff.findUniqueOrThrow({ where: { id: shop.staff.OWNER } });
  const again = await (await browser.newContext()).newPage();
  const signIn = async (password: string) => {
    await again.goto("/login", { waitUntil: "networkidle" });
    await again.fill('input[name="email"]', email);
    await again.fill('input[name="password"]', password);
    await again.click('button[type="submit"]');
  };
  await signIn("wrong-password-x");
  await expect(again.getByText("Incorrect password.")).toBeVisible(); // a stranger learns nothing
  // The right password: said plainly, and no session.
  await db.staff.update({ where: { id: shop.staff.OWNER }, data: { passwordHash: await (await import("bcryptjs")).default.hash("Right!Password-1", 10) } });
  await signIn("Right!Password-1");
  await expect(again.getByText("can't use GemLog OS at the moment")).toBeVisible();
  expect((await again.context().cookies()).some((c) => c.name === "baza_session")).toBe(false);

  await open(`${NAME} shop`);
  await owner.getByLabel("GemLog OS").check();
  await save();
  await seller.goto("/dashboard");
  await expect(seller).toHaveURL(/dashboard/);
});

test("the owner's own business can't be switched off", async () => {
  const first = await db.business.findFirstOrThrow({ orderBy: { createdAt: "asc" }, include: { platformClient: true } });
  await owner.goto(`/platform-admin/clients/${first.platformClient!.id}`, { waitUntil: "networkidle" });
  const box = owner.getByLabel("GemLog OS");
  await expect(box).toBeDisabled();
  await expect(box).toBeChecked();
  // A page changed by hand is refused too.
  await owner.evaluate(() => document.querySelectorAll('[name="use:gemlog-os"]').forEach((e) => e.remove()));
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("This is your own business.", { exact: false })).toBeVisible();
  expect((await db.business.findUniqueOrThrow({ where: { id: first.id } })).active).toBe(true);
});

test("a system needs its key; the owner makes it once and can replace it", async ({ request }) => {
  await owner.goto("/platform-admin/clients", { waitUntil: "networkidle" });
  const row = owner.locator("details", { hasText: "SLAPS" });
  await expect(row).toContainText("Not connected yet");
  await row.locator("summary").click();
  await row.getByRole("button", { name: "Make a connection key" }).click();
  const first = (await owner.getByTestId(`key-${system}`).textContent())!.trim();
  expect(first).toMatch(/^bzk_[\w-]{43}$/);
  const kept = await db.platformConnection.findUniqueOrThrow({ where: { system } });
  expect(JSON.stringify(kept)).not.toContain(first);

  expect((await request.post("/api/platform/access", { data: { account: "x" } })).status()).toBe(401);
  expect((await ask(request, account("a"), "bzk_wrong-wrong-wrong-wrong")).status()).toBe(401);
  expect((await ask(request, "two words", first)).status()).toBe(400);
  expect((await ask(request, account("a"), first)).status()).toBe(200);

  await owner.reload({ waitUntil: "networkidle" });
  await expect(owner.getByTestId(`key-${system}`)).toHaveCount(0);
  await expect(row).toContainText("Connected");
  await row.locator("summary").click();
  await row.getByRole("button", { name: "Replace the key" }).click();
  await row.getByRole("button", { name: "Yes, replace the key" }).click();
  key = (await owner.getByTestId(`key-${system}`).textContent())!.trim();
  expect((await ask(request, account("a"), first)).status()).toBe(401);
  expect((await ask(request, account("a"))).status()).toBe(200);
});

test("an unknown account is let in and shown to the owner, who puts it on the list", async ({ request }) => {
  expect(await allowed(request, account("a").toUpperCase())).toBe(true);
  expect(await db.clientAccess.count({ where: { system, account: account("a") } })).toBe(1);
  await owner.goto("/platform-admin/clients", { waitUntil: "networkidle" });
  const item = owner.locator("li", { has: owner.getByRole("button", { name: "Put on the list" }), hasText: account("a") });
  await tw.shot(owner, "clients-phone", 390, 844);
  await item.getByRole("combobox").selectOption({ label: `${NAME} shop` });
  await item.getByRole("button", { name: "Put on the list" }).click();
  await expect(item).toHaveCount(0);
  await open(`${NAME} shop`);
  await expect(owner.getByLabel("Their account in SLAPS")).toHaveValue(account("a"));
  await expect(owner.getByLabel("SLAPS", { exact: false }).first()).toBeChecked();
});

test("a tick taken away is what the system is told; strict lets in only the list", async ({ request }) => {
  const box = owner.locator(`[name="use:${system}"]`);
  await box.uncheck();
  await save();
  expect(await allowed(request, account("a"))).toBe(false);

  // Another account for the same client: the old one stays off, it doesn't slip back in.
  await owner.getByLabel("Their account in SLAPS").fill(account("b"));
  await box.check();
  await save();
  expect(await allowed(request, account("b"))).toBe(true);
  expect(await allowed(request, account("a"))).toBe(false);

  await owner.goto("/platform-admin/clients", { waitUntil: "networkidle" });
  const row = owner.locator("details", { hasText: "SLAPS" }).last();
  await row.locator("summary").click();
  await row.getByLabel("Only let in clients on this list").check();
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row.getByText("Saved.")).toBeVisible();
  expect(await allowed(request, account("stranger"))).toBe(false);
  expect(await allowed(request, account("b"))).toBe(true);
});

test("a client of another system only: added, checked for mistakes, and removed", async () => {
  await owner.goto("/platform-admin/clients", { waitUntil: "networkidle" });
  await owner.getByText("Add a client", { exact: true }).click();
  await owner.getByLabel("Business name").fill(`${NAME} hotel`);
  await owner.getByLabel("Contact person").fill("A Person");
  await owner.getByRole("button", { name: "Add client" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: `${NAME} hotel` })).toBeVisible();
  await expect(owner.getByText("They have no business in it.")).toBeVisible();

  const box = owner.locator('[name="use:dineflow"]');
  await box.check();
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("DineFlow: write their account, without spaces.")).toBeVisible();
  await box.uncheck();
  // Someone else's account can't be taken.
  await owner.locator(`[name="use:${system}"]`).check();
  await owner.getByLabel("Their account in SLAPS").fill(account("b"));
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText(`already belongs to ${NAME} shop`)).toBeVisible();

  await owner.getByRole("button", { name: "Remove from the list" }).click();
  await expect(owner).toHaveURL(/\/platform-admin\/clients$/);
  expect(await db.platformClient.count({ where: { name: `${NAME} hotel` } })).toBe(0);
});
