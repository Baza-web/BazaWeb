import type { Page } from "@playwright/test";

export type DemoRole = "OWNER" | "ADMIN" | "MANAGER" | "SALES" | "ACCOUNTANT" | "CRAFTSMAN" | "CREATIVE";

/**
 * One demo staff account per role, seeded by `npm run prisma:seed` (Owner)
 * and `npm run seed:demo` (the other six). The CI workflow and local dev
 * setup both run those scripts before the suite, so these must stay in
 * sync with prisma/seed.ts and prisma/demo-data.ts.
 */
export const DEMO_ACCOUNTS: Record<DemoRole, { email: string; password: string }> = {
  OWNER: {
    email: process.env.SEED_OWNER_EMAIL ?? "owner.demo@example.com",
    password: process.env.SEED_OWNER_PASSWORD ?? "Demo@12345-Owner",
  },
  ADMIN: { email: "admin.demo@example.com", password: "Demo@12345" },
  MANAGER: { email: "manager.demo@example.com", password: "Demo@12345" },
  SALES: { email: "sales.demo@example.com", password: "Demo@12345" },
  ACCOUNTANT: { email: "accountant.demo@example.com", password: "Demo@12345" },
  CRAFTSMAN: { email: "craftsman.demo@example.com", password: "Demo@12345" },
  CREATIVE: { email: "creative.demo@example.com", password: "Demo@12345" },
};

export const ALL_ROLES = Object.keys(DEMO_ACCOUNTS) as DemoRole[];

/**
 * Logs in as the given demo role. Waits for the post-login redirect to
 * actually land before calling networkidle — under load, networkidle can
 * resolve while the page is still showing /login, producing a false
 * "login failed" read (see CLAUDE.md's "Known environment gotchas").
 */
export async function loginAs(page: Page, role: DemoRole) {
  const { email, password } = DEMO_ACCOUNTS[role];
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => u.pathname !== "/login", { timeout: 15_000 });
  // A test running next to this one may have given the same address a second business for a moment.
  if (page.url().includes("/login/choose-business")) {
    await page.getByRole("button", { name: new RegExp(`^${process.env.SEED_BUSINESS_NAME ?? "Baza Boutique"}`) }).click();
    await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15_000 });
  }
  await page.waitForLoadState("networkidle");
}

/** The exact denial copy every hard-gated page in src/app/(app) uses. */
export const DENIED_TEXT = "You don't have access to this page.";
