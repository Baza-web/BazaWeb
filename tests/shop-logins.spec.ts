import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { DENIED_TEXT } from "./support/accounts";
import { callAction, recordServerActions } from "./support/gemlab";
import { throwaway } from "./support/throwaway";

/** A login for one shop on the marketplace: its one-time link, what the person sees, and that everything else stays closed to them. */
const prisma = new PrismaClient();
const { run, password, makeBusiness, signIn, removeAll, shot } = throwaway("login", prisma);
const LOGINS = "/inventory/marketplace/logins";
const keeperMail = `keeper.${run}@example.com`;

let house: Awaited<ReturnType<typeof makeBusiness>>;
let next: Awaited<ReturnType<typeof makeBusiness>>;
let link = "";
let keeper: Page;
const brand: Record<string, string> = {};
const item: Record<string, string> = {};
const order: Record<string, string> = {};
const SECRET = `Main Only ${run}`;
const only = (url: string) => new URL(url).pathname;
const row = (sku: string) => prisma.inventoryItem.findUniqueOrThrow({ where: { id: item[sku] } });

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  await removeAll();
  house = await makeBusiness("house", ["OWNER", "ADMIN", "SALES"], { name: `Login House ${run}`, currency: "USD" });
  next = await makeBusiness("next", ["OWNER"], { name: `Login Next ${run}`, currency: "USD" });
  for (const key of ["Ruby", "Pearl"]) brand[key] = (await prisma.brand.create({ data: { businessId: house.id, name: `${key} Room ${run}`, marketOn: true, marketSlug: `${key}-room-${run}`.toLowerCase() } })).id;
  brand.Next = (await prisma.brand.create({ data: { businessId: next.id, name: `Next Room ${run}`, marketOn: true, marketSlug: `next-room-${run}` } })).id;
  const buyer = await prisma.marketBuyer.create({ data: { email: `buyer.${run}@example.com`, name: "Bea Buyer", phone: "447700900222", country: "United Kingdom", address: "1 Test Lane", passwordHash: "x", passwordChangedAt: new Date(0) } });
  for (const [key, brandId, name] of [["ruby", brand.Ruby, `Ruby Piece ${run}`], ["pearl", brand.Pearl, `Pearl Piece ${run}`], ["main", null, SECRET]] as const) {
    item[key] = (await prisma.inventoryItem.create({ data: { businessId: house.id, branchId: house.branchId, brandId, sku: `LG-${run}-${key}`, name, category: "LOOSE_STONE", costPrice: 77123, sellingPrice: 900, visibility: "PUBLIC" } })).id;
    order[key] = (await prisma.marketOrder.create({ data: { businessId: house.id, brandId, buyerId: buyer.id, itemId: item[key], status: "ASKED", isOffer: false, itemName: name, itemSku: key, amount: 900, currency: "USD", buyerName: buyer.name, buyerPhone: buyer.phone, buyerCountry: buyer.country, buyerAddress: buyer.address, answerBy: new Date(Date.now() + 86400000) } })).id;
  }
});
test.afterAll(async () => {
  await removeAll();
  await prisma.marketBuyer.deleteMany({ where: { email: `buyer.${run}@example.com` } });
  await prisma.$disconnect();
});

test("the owner makes links; a salesperson can't", async ({ browser }) => {
  const sales = await signIn(browser, "house", "SALES");
  await sales.goto(LOGINS);
  await expect(sales.getByText(DENIED_TEXT)).toBeVisible();

  const owner = await signIn(browser, "house");
  await owner.goto(LOGINS);
  await expect(owner.getByText("Next Room")).toHaveCount(0);
  const calls = recordServerActions(owner);
  await owner.getByRole("button", { name: "Make 2 links" }).click();
  await expect(owner.getByText("2 links are ready.")).toBeVisible();
  await shot(owner, "logins", 390, 844);
  const card = owner.getByRole("listitem").filter({ hasText: `Ruby Room ${run}` });
  link = (await card.locator("p.select-all").textContent())!;
  expect(link).toMatch(/\/first-login\/[a-z0-9]+-[0-9a-f]{40}$/);
  await expect(card.getByRole("link", { name: /Send by WhatsApp/ })).toHaveAttribute("href", new RegExp(encodeURIComponent(link).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  // Pressing the salesperson's own copy of that button does nothing either.
  expect(calls.length).toBeGreaterThan(0);
  const before = await prisma.shopInvite.count();
  await prisma.shopInvite.updateMany({ where: { businessId: house.id }, data: { usedAt: new Date() } });
  await callAction(sales, calls[0], calls[0].body);
  expect(await prisma.shopInvite.count()).toBe(before);
  await prisma.shopInvite.updateMany({ where: { businessId: house.id }, data: { usedAt: null } });
});

test("a changed or cancelled link opens nothing", async ({ browser }) => {
  const anyone = await (await browser.newContext()).newPage();
  const end = link.at(-1) === "0" ? "1" : "0";
  for (const bad of [link.slice(0, -1) + end, link.replace(/-[0-9a-f]{40}$/, ""), `${link}00`]) {
    await anyone.goto(only(bad));
    await expect(anyone.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
  }
  const pearl = await prisma.shopInvite.findFirstOrThrow({ where: { brandId: brand.Pearl } });
  const owner = await signIn(browser, "house");
  await owner.goto(LOGINS);
  const card = owner.getByRole("listitem").filter({ hasText: `Pearl Room ${run}` });
  const theirs = (await card.locator("p.select-all").textContent())!;
  await prisma.shopInvite.update({ where: { id: pearl.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await anyone.goto(only(theirs));
  await expect(anyone.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
  await prisma.shopInvite.update({ where: { id: pearl.id }, data: { expiresAt: new Date(Date.now() + 86400000) } });
  await owner.reload();
  await card.getByRole("button", { name: "Cancel this link" }).click();
  await expect(owner.getByText("That link doesn't work any more.")).toBeVisible();
  await anyone.goto(only(theirs));
  await expect(anyone.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});

const fill = async (page: Page, mail: string, pass = password) => {
  await page.getByLabel("Your name").fill("Kiki Keeper");
  await page.getByLabel("Email", { exact: true }).fill(mail);
  await page.locator("#password").fill(pass);
  await page.getByRole("button", { name: "Open my shop" }).click();
};

test("the person chooses their own password and is in their shop; the link is used up", async ({ browser }) => {
  keeper = await (await browser.newContext()).newPage();
  await keeper.goto(only(link));
  await expect(keeper.getByRole("heading", { name: `Ruby Room ${run}` })).toBeVisible();
  await shot(keeper, "first-login", 390, 844);
  await fill(keeper, keeperMail, "short");
  await expect(keeper.getByText(/at least 10/i).last()).toBeVisible();
  // An address that has a login there, and the platform owner's own, are refused.
  const admin = (process.env.PLATFORM_SUPERADMIN_EMAILS ?? "").split(",")[0].trim();
  for (const taken of [`owner.house.${run}@example.com`, ...(admin ? [admin] : [])]) {
    await fill(keeper, taken);
    await expect(keeper.locator("#email-problem", { hasText: /has a login at .* already/ })).toBeVisible();
  }
  await fill(keeper, keeperMail);
  await keeper.waitForURL(/\/my-shop$/);
  await expect(keeper.getByRole("main").getByRole("heading", { name: `Ruby Room ${run}`, level: 1 })).toBeVisible();
  await expect(keeper.getByText(`Ruby Piece ${run}`).first()).toBeVisible();
  for (const hidden of [`Pearl Piece ${run}`, SECRET]) await expect(keeper.getByText(hidden)).toHaveCount(0);
  await shot(keeper, "keeper-shop", 390, 844);
  await shot(keeper, "keeper-shop-wide");
  const staff = await prisma.staff.findFirstOrThrow({ where: { email: keeperMail } });
  expect(staff).toMatchObject({ role: "SHOPKEEPER", shopBrandId: brand.Ruby, businessId: house.id, active: true });
  expect(await prisma.notification.count({ where: { businessId: house.id, title: { contains: "has a login" } } })).toBe(2);

  const second = await (await browser.newContext()).newPage();
  await second.goto(only(link));
  await expect(second.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});

/** Every page file of the app, with real ids of the same business where one is asked for. */
function pages(dir: string, at = ""): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isFile()) return e.name === "page.tsx" ? [at || "/"] : [];
    const part = /^\(.*\)$/.test(e.name) ? "" : `/${e.name.startsWith("[") ? item.main : e.name}`;
    return pages(path.join(dir, e.name), at + part);
  });
}

test("nothing else of the business opens for them: every page and every download", async () => {
  test.setTimeout(180_000);
  const THEIRS = /^\/(my-shop|market-orders|listing-help|account|notifications)(\/|$)/;
  const all = [...pages("src/app/(app)"), ...pages("src/app/platform-admin", "/platform-admin")];
  expect(all.length).toBeGreaterThan(80);
  const leaks: string[] = [];
  const closed = all.filter((p) => !THEIRS.test(p) && p !== "/not-included");
  for (let i = 0; i < closed.length; i += 6) {
    await Promise.all(
      closed.slice(i, i + 6).map(async (p) => {
        const res = await keeper.request.get(p, { maxRedirects: 0 });
        const to = res.headers().location ?? "";
        // With the marketplace at its own address, the rest of the system is at another one, where they aren't signed in.
        const elsewhere = to.startsWith("http") && new URL(to).host !== new URL(keeper.url()).host;
        if (res.status() >= 300 && res.status() < 400 && (elsewhere || /\/(my-shop|not-included)/.test(to))) return;
        const text = await res.text();
        // A page that streams its frame first redirects inside the page.
        if (/NEXT_REDIRECT;[a-z]+;\/my-shop/.test(text) || res.status() === 404) return;
        leaks.push(`${p} ${res.status()} ${to}`);
      }),
    );
  }
  for (const what of fs.readdirSync("src/app/api/export")) {
    const res = await keeper.request.get(`/api/export/${what}`, { maxRedirects: 0 });
    if (res.status() === 200) leaks.push(`/api/export/${what}`);
  }
  for (const p of ["/api/auth/google/gmail/connect", "/api/auth/google/drive/connect", "/api/auth/meta/connect", `/api/stone-report/${item.main}`, "/api/platform/owner-sign-in"]) {
    const res = await keeper.request.get(p, { maxRedirects: 0 });
    if (res.status() === 200 || /google|facebook/.test(res.headers().location ?? "")) leaks.push(p);
  }
  expect(leaks).toEqual([]);
});

test("another shop's pieces and orders can't be opened, changed or answered by their id", async () => {
  for (const key of ["pearl", "main"]) {
    for (const p of [`/my-shop/${item[key]}`, `/listing-help/${item[key]}`, `/market-orders/${order[key]}`]) {
      const res = await keeper.request.get(p);
      const text = await res.text();
      expect(text.includes(key === "main" ? SECRET : `Pearl Piece ${run}`), p).toBe(false);
    }
  }
  // The keeper's own press, sent again with the other piece's id: server actions carry it in their bound arguments.
  await keeper.goto("/my-shop");
  const calls = recordServerActions(keeper);
  await keeper.getByRole("button", { name: /^Hide/ }).click();
  await expect.poll(async () => (await row("ruby")).visibility).toBe("SHOP");
  const press = calls.find((c) => c.body.includes(item.ruby))!;
  for (const key of ["pearl", "main"]) await callAction(keeper, press, press.body.replaceAll(item.ruby, item[key]));
  // Nor may they mark their own as sold: that needs an invoice.
  await callAction(keeper, press, press.body.replace('"hide"', '"sold"'));
  expect((await row("ruby")).status).toBe("IN_STOCK");
  for (const key of ["pearl", "main"]) expect((await row(key)).visibility).toBe("PUBLIC");
  await keeper.goto("/my-shop");
  await keeper.getByRole("button", { name: /^Show/ }).first().click();
  await expect.poll(async () => (await row("ruby")).visibility).toBe("PUBLIC");
});

test("they add a piece: it is in their shop, and never shows what things cost", async () => {
  await keeper.goto("/my-shop/new", { waitUntil: "networkidle" });
  await keeper.locator('[name="category"]').selectOption("RING");
  await keeper.locator('input[type="file"][accept^="image"]').setInputFiles("public/market/share.jpg");
  await expect(keeper.getByAltText("Photo 1")).toBeVisible();
  await keeper.locator('input[name="name"]').fill(`New By Keeper ${run}`);
  await keeper.locator('input[name="sellingPrice"]').fill("250");
  await keeper.getByRole("button", { name: "Put it in my shop" }).click();
  await keeper.waitForURL(/\/my-shop\?/);
  const made = await prisma.inventoryItem.findFirstOrThrow({ where: { businessId: house.id, name: `New By Keeper ${run}` } });
  expect(made).toMatchObject({ brandId: brand.Ruby, visibility: "PUBLIC" });
  expect(await keeper.content()).not.toContain("77123");
});

test("they answer their own order; how buyers pay comes from the business, and only it says the money came", async ({ browser }) => {
  await keeper.goto("/market-orders");
  await expect(keeper.getByText(`Ruby Piece ${run}`).first()).toBeVisible();
  for (const hidden of [`Pearl Piece ${run}`, SECRET, "Bank account"]) await expect(keeper.getByText(hidden)).toHaveCount(0);
  await keeper.goto(`/market-orders/${order.ruby}`);
  await expect(keeper.getByText(/written how buyers pay yet/).first()).toBeVisible();
  await expect(keeper.locator('textarea[name="payInfo"]')).toHaveCount(0);
  await prisma.business.update({ where: { id: house.id }, data: { marketPayInfo: `Pay into the house account ${run}` } });
  await keeper.reload();
  await expect(keeper.getByText(new RegExp(`Pay into the house account ${run}`)).first()).toBeVisible();
  await shot(keeper, "keeper-order", 390, 844);
  await keeper.locator('input[name="deliveryCost"]').first().fill("12");
  await keeper.getByRole("button", { name: /^Yes, sell it/ }).click();
  await expect.poll(async () => (await prisma.marketOrder.findUniqueOrThrow({ where: { id: order.ruby } })).status).toBe("ACCEPTED");
  expect((await prisma.marketOrder.findUniqueOrThrow({ where: { id: order.ruby } })).payInfo).toBe(`Pay into the house account ${run}`);
  await keeper.goto(`/market-orders/${order.ruby}`);
  await expect(keeper.getByText(/They mark it here when it has arrived/)).toBeVisible();
  await expect(keeper.getByRole("button", { name: "The money has arrived" })).toHaveCount(0);

  const owner = await signIn(browser, "house");
  await owner.goto("/market-orders");
  for (const all of [`Ruby Piece ${run}`, `Pearl Piece ${run}`, SECRET]) await expect(owner.getByText(all).first()).toBeVisible();
});

test("they change how their shop looks to buyers, not another one", async () => {
  await keeper.goto("/my-shop");
  await keeper.getByLabel("About this shop").fill("Rubies, picked by Kiki.");
  await keeper.locator("section", { has: keeper.getByRole("heading", { name: "How buyers see your shop" }) }).getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await prisma.brand.findUniqueOrThrow({ where: { id: brand.Ruby } })).marketAbout).toBe("Rubies, picked by Kiki.");
  expect((await prisma.brand.findUniqueOrThrow({ where: { id: brand.Pearl } })).marketAbout).toBeNull();
});

test("the staff lists don't show them, and the login can be taken away and given back", async ({ browser }) => {
  const owner = await signIn(browser, "house");
  for (const p of ["/staff", "/roster", "/tasks", "/inbox"]) {
    const body = await (await owner.request.get(p)).text();
    if (p !== "/staff") expect(body.includes("Kiki Keeper"), p).toBe(false);
  }
  await owner.goto(LOGINS);
  const card = owner.getByRole("listitem").filter({ hasText: `Ruby Room ${run}` });
  await card.getByText("Take the login away").click();
  await card.getByRole("button", { name: /can't sign in any more/ }).click();
  await expect(owner.getByText("Kiki Keeper can't sign in any more.")).toBeVisible();
  await keeper.goto("/my-shop");
  await expect(keeper).toHaveURL(/\/login/);

  await card.getByRole("button", { name: "Make a link" }).click();
  await expect(owner.getByText(/is ready\.$/)).toBeVisible();
  await keeper.goto(only((await card.locator("p.select-all").textContent())!));
  await fill(keeper, keeperMail, `${password}2`);
  await keeper.waitForURL(/\/my-shop$/);
  expect(await prisma.staff.count({ where: { email: keeperMail } })).toBe(1);
});
