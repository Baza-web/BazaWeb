import crypto from "node:crypto";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { PrismaClient, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";

/** Businesses made for one spec and removed after it. `prefix` starts every slug, and is what the clean-up looks for. */
export function throwaway(prefix: string, prisma: PrismaClient) {
  const run = crypto.randomBytes(3).toString("hex");
  const password = `Tw!${crypto.randomBytes(12).toString("base64url")}`; // new every run, deleted afterwards
  const signedIn: Record<string, Awaited<ReturnType<BrowserContext["storageState"]>>> = {};
  const email = (key: string, role: string) => `${role}.${key}.${run}@example.com`.toLowerCase();

  async function makeBusiness(key: string, roles: Role[], data: { name: string; currency?: string; tradeApprovedAt?: Date; tools?: string[] }) {
    const business = await prisma.business.create({
      data: { slug: `${prefix}-${key}-${run}`, plan: "PRO", grantedFree: true, subdomainEnabled: true, storefrontEnabled: true, whatsappContactNumber: "66800000000", ...data },
    });
    const branch = await prisma.branch.create({ data: { name: "Main", businessId: business.id } });
    const passwordHash = await bcrypt.hash(password, 10);
    const staff: Record<string, string> = {};
    for (const role of roles) {
      staff[role] = (await prisma.staff.create({ data: { name: `${key} ${role}`, email: email(key, role), passwordHash, role, branchId: branch.id, businessId: business.id } })).id;
    }
    return { id: business.id, slug: business.slug, branchId: branch.id, staff };
  }

  /** Signs in once per person: the server allows only so many sign-ins from one address. */
  async function signIn(browser: Browser, key: string, role = "OWNER", scale = process.env.SHOTS_DIR ? 2 : 1): Promise<Page> {
    const who = email(key, role);
    const page = await (await browser.newContext({ storageState: signedIn[who], deviceScaleFactor: scale })).newPage();
    if (signedIn[who]) return page;
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', who);
    await page.fill('input[name="password"]', password);
    await page.click('form:has(input[type="password"]) button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.includes("/login"));
    signedIn[who] = await page.context().storageState();
    return page;
  }

  /** Every table with a businessId, emptied for these businesses until nothing is left that points at another row. */
  async function removeAll() {
    const made = await prisma.business.findMany({ where: { slug: { startsWith: `${prefix}-` } }, select: { id: true } });
    if (made.length === 0) return;
    const list = made.map((b) => `'${b.id}'`).join(",");
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'businessId'`;
    let left = tables.map((t) => t.table_name);
    for (let pass = 0; left.length > 0 && pass < 12; pass++) {
      const failed: string[] = [];
      for (const table of left) {
        await prisma.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "businessId" IN (${list})`).catch(() => failed.push(table));
      }
      left = failed;
    }
    await prisma.business.deleteMany({ where: { id: { in: made.map((b) => b.id) } } });
  }

  /** Pictures for a person to look at, only when SHOTS_DIR is set. */
  async function shot(page: Page, name: string, width = 1280, height = 900) {
    const dir = process.env.SHOTS_DIR;
    if (!dir) return;
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500); // the side menu slides away on a phone
    await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  return { run, password, email, makeBusiness, signIn, removeAll, shot };
}
