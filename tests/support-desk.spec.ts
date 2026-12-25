import { expect, test, type Browser, type Page } from "@playwright/test";
import { loginAs } from "./support/accounts";
import { testDb } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/**
 * The help desk: what a customer sees, what the platform owner sees, and that
 * nobody else sees either. Needs the app started with
 *   PLATFORM_SUPERADMIN_EMAILS=<the demo Owner> CRON_TOKEN=local-test
 *   ANTHROPIC_API_KEY=local ANTHROPIC_BASE_URL=http://127.0.0.1:4640
 * and scripts/fake-ai.mjs on 4640. SUPPORT_NO_AI=1 runs only the test for an
 * app started without any AI key.
 */
const db = testDb();
const tw = throwaway("support-test", db);
const REFUSED = "You don't have access to this page.";
const mail = (who: string) => `${who}.${tw.run}@example.com`;
const NO_AI = process.env.SUPPORT_NO_AI === "1";
let ip = 0;

test.describe.configure({ mode: "serial" });
const clean = () => db.supportTicket.deleteMany({ where: { OR: [{ customerEmail: { endsWith: `.${tw.run}@example.com` } }, { subject: { startsWith: "Support test" } }] } });
let guideBefore: string | null = null;
test.beforeAll(async () => {
  await tw.removeAll();
  guideBefore = (await db.supportGuide.findUnique({ where: { system: "gemlog-os" } }))?.notes ?? null;
});
test.afterAll(async () => {
  await clean();
  await db.notification.deleteMany({ where: { link: { startsWith: "/platform-admin/support/" }, body: { contains: "Support test" } } });
  if (guideBefore === null) await db.supportGuide.deleteMany({ where: { system: "gemlog-os" } });
  else await db.supportGuide.update({ where: { system: "gemlog-os" }, data: { notes: guideBefore } });
  await tw.removeAll();
});

/** A visitor who isn't signed in, each from an address of their own, as nginx reports it. */
const visitor = async (browser: Browser, address = `203.0.113.${++ip}`) => (await browser.newContext({ extraHTTPHeaders: { "x-real-ip": address } })).newPage();

async function ask(page: Page, who: string, subject: string, message: string) {
  await page.goto("/help?product=gemlog-os", { waitUntil: "networkidle" });
  await page.getByLabel("What is it about?").fill(`Support test: ${subject}`);
  await page.getByLabel("Your question").fill(message);
  if (await page.getByLabel("Your name").isVisible()) {
    await page.getByLabel("Your name").fill(who);
    await page.getByLabel("Your email").fill(mail(who));
  }
  await page.getByRole("button", { name: "Send my question" }).click();
}
const opened = (page: Page) => page.waitForURL(/\/help\/t\//);
const ticket = (subject: string) => db.supportTicket.findFirstOrThrow({ where: { subject: `Support test: ${subject}` }, include: { messages: { orderBy: { createdAt: "asc" } } } });

test("without an AI key every question still arrives, and goes to the owner", async ({ browser }) => {
  test.skip(!NO_AI, "for an app without an AI key");
  const page = await visitor(browser);
  await ask(page, "nokey", "no key", "How do I print a sticker for a ring?");
  await opened(page);
  await expect(page.getByText("With our team.")).toBeVisible({ timeout: 15_000 });
  expect((await ticket("no key")).handOverReason).toBe("The assistant is not switched on");
  const owner = await (await browser.newContext()).newPage();
  await loginAs(owner, "OWNER");
  await owner.goto("/platform-admin/support");
  await expect(owner.getByText("The assistant is off")).toBeVisible();
  await expect(owner.getByText("Support test: no key")).toBeVisible();
});

test("a visitor asks, is answered, writes more and says it is solved", async ({ browser }) => {
  test.skip(NO_AI);
  const page = await visitor(browser);
  await ask(page, "visitor", "stickers", "How do I print a sticker for a ring? [slow]");
  await opened(page);
  await expect(page.getByText("Being answered.")).toBeVisible();
  await expect(page.getByText("Open the item and press Print label.")).toBeVisible({ timeout: 15_000 });
  await tw.shot(page, "support-customer", 390, 844);

  await page.getByLabel("Write more").fill("And for a loose stone?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Open the item and press Print label.")).toHaveCount(2, { timeout: 15_000 });
  await expect(page.getByLabel("Write more")).toHaveValue("");
  await page.getByRole("button", { name: "Yes, it's solved" }).click();
  await expect(page.getByText("Solved.", { exact: true })).toBeVisible();
  expect((await ticket("stickers")).status).toBe("RESOLVED");
});

test("the private link is the only way in: a changed one, another ticket's or a broken one opens nothing", async ({ browser }) => {
  test.skip(NO_AI);
  const page = await visitor(browser);
  await ask(page, "private", "private link", "Where do I find the marketplace?");
  await opened(page);
  const [id, sign] = new URL(page.url()).pathname.split("/").at(-1)!.split(".");
  const other = await ticket("stickers");
  for (const key of [id, `${id}.`, `${id}.${"A".repeat(sign.length)}`, `${other.id}.${sign}`, `${id}.${sign}x`, "%E0%A4%A"]) {
    const response = await page.goto(`/help/t/${key}`);
    expect(response!.status(), key).toBeGreaterThanOrEqual(400);
    expect(response!.status(), key).toBeLessThan(500);
    await expect(page.getByText("Where do I find the marketplace?")).toHaveCount(0);
  }
});

test("money goes to the owner with a bell, the owner answers, and the customer reads it", async ({ browser }) => {
  test.skip(NO_AI);
  const page = await visitor(browser);
  await ask(page, "money", "money back", "I paid twice, please refund one of them.");
  await opened(page);
  await expect(page.getByText("With our team.")).toBeVisible({ timeout: 15_000 });
  const t = await ticket("money back");
  expect(t.handOverReason).toBe("About money already paid");

  const owner = await (await browser.newContext()).newPage();
  await loginAs(owner, "OWNER");
  await expect.poll(() => db.notification.count({ where: { link: `/platform-admin/support/${t.id}` } })).toBe(1);
  await owner.goto("/platform-admin/support");
  await expect(owner.getByText("About money already paid").first()).toBeVisible();
  await tw.shot(owner, "support-inbox", 390, 844);
  await owner.getByRole("link", { name: /money back/ }).click();
  await owner.getByLabel("Your answer").fill("Sorry about that. I sent one payment back today.");
  await owner.getByRole("button", { name: "Send answer" }).click();
  await expect(owner.getByText("Answered, waiting for the customer")).toBeVisible();
  await tw.shot(owner, "support-ticket", 390, 844);
  await page.reload();
  await expect(page.getByText("Sorry about that. I sent one payment back today.")).toBeVisible();
  await expect(page.getByText("Our team", { exact: false }).first()).toBeVisible();

  // It stays with the person who took it, whatever the customer writes next.
  await page.getByLabel("Write more").fill("Thank you, and how do I print a sticker?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("With our team.")).toBeVisible();
  expect((await ticket("money back")).messages.filter((m) => m.author === "ASSISTANT")).toHaveLength(1);
});

test("the owner teaches the assistant, and the next answer uses it", async ({ browser }) => {
  test.skip(NO_AI);
  const owner = await (await browser.newContext()).newPage();
  await loginAs(owner, "OWNER");
  await owner.goto("/platform-admin/support", { waitUntil: "networkidle" });
  await owner.locator("summary", { hasText: "GemLog OS" }).click();
  await owner.getByLabel(/Your own notes for GemLog Marketplace and GemLog OS/).fill("We are closed on Fridays.");
  await owner.getByRole("button", { name: "Save" }).first().click();
  await expect(owner.getByText("Saved. The assistant uses it from now on.")).toBeVisible();
  const page = await visitor(browser);
  await ask(page, "taught", "opening days", "Which days are you open for printing?");
  await opened(page);
  await expect(page.getByText("We are closed on Fridays.")).toBeVisible({ timeout: 15_000 });
});

test("what the assistant can't answer properly is never shown; the owner gets it after three tries", async ({ browser, request }) => {
  test.skip(NO_AI);
  const unsure = await visitor(browser);
  await ask(unsure, "unsure", "unsure", "Do you support my printer? [unsure]");
  await opened(unsure);
  await expect(unsure.getByText("With our team.")).toBeVisible({ timeout: 15_000 });
  expect((await ticket("unsure")).handOverReason).toBe("Not in the notes");

  for (const word of ["broken", "nonsense"]) {
    const page = await visitor(browser);
    await ask(page, word, word, `Please help me with this one [${word}]`);
    await opened(page);
    await expect.poll(async () => (await ticket(word)).failedTries, { timeout: 15_000 }).toBe(1);
    for (const tries of [2, 3]) {
      await db.supportTicket.updateMany({ where: { subject: `Support test: ${word}` }, data: { lastCustomerAt: new Date(Date.now() - 120_000) } });
      expect((await request.get("/api/cron/support-desk?token=local-test")).ok()).toBe(true);
      const t = await ticket(word);
      expect([t.status, t.failedTries]).toEqual(tries === 3 ? ["NEEDS_PERSON", 2] : ["NEW", 2]);
    }
    await page.reload();
    await expect(page.getByText("I refunded you")).toHaveCount(0);
    await expect(page.getByText("With our team.")).toBeVisible();
  }
});

test("the sweep reminds once a day and closes what went quiet; it needs the token", async ({ request }) => {
  test.skip(NO_AI);
  expect((await request.get("/api/cron/support-desk")).status()).toBe(403);
  expect((await request.get("/api/cron/support-desk?token=wrong")).status()).toBe(403);
  const waiting = await ticket("unsure");
  await db.supportTicket.update({ where: { id: waiting.id }, data: { lastCustomerAt: new Date(Date.now() - 5 * 3600_000) } });
  const quiet = await ticket("opening days");
  await db.$executeRaw`UPDATE "SupportTicket" SET "updatedAt" = now() - interval '8 days' WHERE id = ${quiet.id}`;
  await request.get("/api/cron/support-desk?token=local-test");
  await request.get("/api/cron/support-desk?token=local-test");
  expect(await db.notification.count({ where: { link: `/platform-admin/support/${waiting.id}`, title: { contains: "still waiting" } } })).toBe(1);
  expect((await ticket("opening days")).status).toBe("RESOLVED");
});

test("staff of a business ask with their own name, see only their own questions, and never the owner's page", async ({ browser }) => {
  test.skip(NO_AI);
  await tw.makeBusiness("a", ["OWNER", "SALES"], { name: "Support Shop" });
  const sales = await tw.signIn(browser, "a", "SALES");
  await sales.goto("/dashboard", { waitUntil: "networkidle" });
  await sales.getByRole("link", { name: "Help" }).click();
  await expect(sales.getByText("Support Shop")).toBeVisible();
  await ask(sales, "", "from staff", "How do I print a sticker for a ring?");
  await opened(sales);
  const t = await ticket("from staff");
  expect(t.customerName).toBe("a SALES");
  expect(t.businessId).not.toBeNull();
  await sales.goto("/help");
  await expect(sales.getByRole("link", { name: /from staff/ })).toBeVisible();

  const boss = await tw.signIn(browser, "a", "OWNER");
  await boss.goto("/help");
  await expect(boss.getByText("Support test: from staff")).toHaveCount(0);
  for (const page of [sales, boss])
    for (const path of ["/platform-admin/support", `/platform-admin/support/${t.id}`]) {
      await page.goto(path);
      await expect(page.getByText(REFUSED), path).toBeVisible();
      await expect(page.getByText("Support test"), path).toHaveCount(0);
    }
  const nobody = await visitor(browser);
  await nobody.goto(`/platform-admin/support/${t.id}`);
  await expect(nobody).toHaveURL(/\/login/);

  // The owner's open page, sent with someone else's sign-in: refused on the action itself.
  const owner = await (await browser.newContext()).newPage();
  await loginAs(owner, "OWNER");
  await owner.goto(`/platform-admin/support/${t.id}`, { waitUntil: "networkidle" });
  await owner.context().clearCookies();
  await owner.context().addCookies(await boss.context().cookies());
  await owner.getByLabel("Your answer").fill("This must not be sent");
  await owner.getByRole("button", { name: "Send answer" }).click();
  await owner.waitForTimeout(1500);
  expect((await ticket("from staff")).messages.filter((m) => m.author === "OWNER")).toHaveLength(0);
});

test("one visitor can't flood the desk, and what they typed is kept", async ({ browser }) => {
  test.skip(NO_AI);
  const page = await visitor(browser, "203.0.113.250");
  for (let i = 1; i <= 5; i++) {
    await ask(page, "flood", `flood ${i}`, "Where is the marketplace button?");
    await opened(page);
  }
  await ask(page, "flood", "flood 6", "Where is the marketplace button?");
  await expect(page.getByRole("alert").filter({ hasText: "a lot of messages" })).toBeVisible();
  await expect(page.getByLabel("Your question")).toHaveValue("Where is the marketplace button?");
  expect(await db.supportTicket.count({ where: { subject: "Support test: flood 6" } })).toBe(0);
});

test("the partners' website: a message becomes a ticket for a person, from that website only", async ({ request, browser }) => {
  const AURA = "https://aura.baza-boutique.com";
  const send = (form: Record<string, string>, headers: Record<string, string> = {}, address = `203.0.113.${++ip}`) =>
    request.post("/api/platform/enquiry", { multipart: { name: "Partner", email: mail("partner"), want: "Buy a system", system: "GemLog OS", message: "Support test: we have forty jewellers as customers.", ...form }, headers: { origin: AURA, "x-real-ip": address, ...headers } });
  const open = await request.get("/api/platform/enquiry");
  expect(await open.json()).toEqual({ open: true });
  expect(open.headers()["access-control-allow-origin"]).toBe(AURA);

  expect((await send({}, { origin: "https://elsewhere.example" })).status()).toBe(403);
  expect((await send({ website: "x" })).status()).toBe(429);
  for (const bad of [{ name: " " }, { email: "nobody" }, { want: "Give me the keys" }, { message: "hi" }] as Record<string, string>[]) {
    const refused = await send(bad);
    expect(refused.status(), JSON.stringify(bad)).toBe(400);
    expect((await refused.json()).error).toBeTruthy();
  }
  expect(await db.supportTicket.count({ where: { customerEmail: mail("partner") } })).toBe(0);

  const sent = await send({});
  expect(sent.status()).toBe(200);
  const { page: path } = await sent.json();
  const mine = { where: { customerEmail: mail("partner") }, include: { messages: true } };
  await expect.poll(async () => (await db.supportTicket.findFirstOrThrow(mine)).status).toBe("NEEDS_PERSON");
  const saved = await db.supportTicket.findFirstOrThrow(mine);
  expect(saved).toMatchObject({ system: "partners", subject: "Buy a system: GemLog OS", customerName: "Partner" });
  expect(saved.handOverReason).not.toBe("The assistant wasn't sure");
  const page = await visitor(browser);
  await page.goto(path);
  await expect(page.getByText("we have forty jewellers as customers.")).toBeVisible();
  await page.context().close();

  // One visitor can't fill the desk.
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await send({ email: mail(`flood${i}`) }, {}, "203.0.113.251")).status());
  expect(codes).toEqual([200, 200, 200, 200, 200, 429, 429]);
});
