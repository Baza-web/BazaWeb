import { test, expect } from "@playwright/test";
import { ALL_ROLES, DENIED_TEXT, loginAs, type DemoRole } from "./support/accounts";

/**
 * Every role × every route in src/app/(app) that has its own hard authorization
 * gate (one that renders DENIED_TEXT instead of the page for a disallowed role).
 *
 * This table is NOT derived from the nav array or from src/lib/rbac.ts — CLAUDE.md
 * is explicit that nav visibility is not access control, and a real vulnerability
 * class in this repo's history was exactly a new route missing the gate its nav
 * entry implied. `allowed` here is hand-verified against the actual `if (!canXxx(...))`
 * check at the top of each page.tsx (see the git history around this file's
 * introduction for how each row was derived). When a route's gate changes, update
 * this table in the SAME commit — a mismatch here should fail CI, not get "fixed"
 * by relaxing the table to match whatever the code currently does.
 */
const GATED_ROUTES: { path: string; allowed: DemoRole[] }[] = [
  { path: "/accounting", allowed: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"] },
  { path: "/accounting/opening-balances", allowed: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"] },
  { path: "/activity", allowed: ["OWNER", "ADMIN"] },
  { path: "/branches", allowed: ["OWNER", "ADMIN"] },
  { path: "/brands", allowed: ["OWNER", "ADMIN"] },
  { path: "/brokers", allowed: ["OWNER", "ADMIN"] },
  { path: "/certification", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] },
  { path: "/brokers/buyers", allowed: ["OWNER", "ADMIN"] },
  { path: "/creative", allowed: ["OWNER", "ADMIN", "CREATIVE"] },
  { path: "/deletion-requests", allowed: ["OWNER", "ADMIN"] },
  { path: "/edit-requests", allowed: ["OWNER", "ADMIN"] },
  { path: "/groups", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/import", allowed: ["OWNER"] },
  // Label templates + the "show price on QR page" switch — business-wide settings
  // (canManageLabelTemplates). Printing itself is /inventory/labels, in OPEN_ROUTES below.
  { path: "/inventory/labels/templates", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  // Choosing what the public and other dealers can see (canPublishItems).
  { path: "/inventory/marketplace", allowed: ["OWNER", "ADMIN"] },
  // Connecting a Shopify collection (canRunShop); its actions are in tests/shopify-shelf.spec.ts.
  { path: "/inventory/marketplace/shopify", allowed: ["OWNER", "ADMIN"] },
  { path: "/inventory/marketplace/brands", allowed: ["OWNER", "ADMIN"] },
  { path: "/inventory/marketplace/brands/main", allowed: ["OWNER", "ADMIN"] },
  // Buyers' orders and offers (canRunShop); the actions and other shops' orders are in tests/market-orders.spec.ts.
  { path: "/market-orders", allowed: ["OWNER", "ADMIN"] },
  // Cutter / lab directory: part of managing inventory (canManageInventory).
  { path: "/inventory/directory", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { path: "/inventory/price-code", allowed: ["OWNER", "ADMIN"] },
  // Show booths (canViewBooths).
  { path: "/inventory/booths", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] },
  // Name necklace designs (canUseNameNecklaces).
  { path: "/name-necklaces", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "CRAFTSMAN"] },
  { path: "/purchasing", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] },
  { path: "/qr", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/repairs", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "CRAFTSMAN"] },
  { path: "/reports", allowed: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT"] },
  { path: "/sales", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] },
  // The demo business has no store connected: whoever may connect one is taken to that page. More in tests/shopify-orders.spec.ts.
  { path: "/shopify-orders", allowed: ["OWNER", "ADMIN", "ACCOUNTANT"] },
  { path: "/shopify-orders/connect", allowed: ["OWNER", "ADMIN"] },
  { path: "/settings", allowed: ["OWNER"] },
  { path: "/settings/plan", allowed: ["OWNER"] },
  { path: "/staff", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/targets", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  // Role gate only; an unapproved business gets an explanation instead of stones (tests/marketplace.spec.ts).
  { path: "/trade", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { path: "/travel", allowed: ["OWNER", "ADMIN"] },
  { path: "/whatsapp-orders", allowed: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] },
  { path: "/workshop", allowed: ["OWNER", "ADMIN", "MANAGER", "CRAFTSMAN"] },
];

/**
 * Routes that are intentionally open to every authenticated role — the page
 * itself scopes what data each role sees (e.g. "my shifts" vs the full
 * roster), rather than gating entry. These only get a smoke check: no crash,
 * and — just as importantly — no accidental DENIED_TEXT, since that would
 * mean someone tightened a check here without updating this table (which
 * would itself be a product regression: these are meant to stay open).
 */
const OPEN_ROUTES = [
  "/dashboard",
  "/account",
  "/inbox",
  "/notifications",
  "/attendance",
  "/customers",
  "/inventory",
  // Any role that can see an inventory item can print its QR label (prices are
  // withheld per role inside the page, not by blocking it).
  "/inventory/labels",
  // Stone custody — open like the Inventory list it sits under; it shows no prices or costs.
  "/inventory/where",
  "/inventory/recutting",
  "/inventory/lab-trips",
  "/leave",
  "/orders",
  "/roster",
  "/tasks",
];

for (const role of ALL_ROLES) {
  test(`RBAC matrix — ${role}`, async ({ page }) => {
    // One login and 30-odd full page loads per role: more than the 30 s default allows on a slow machine.
    test.setTimeout(180_000);
    await loginAs(page, role);

    for (const { path, allowed } of GATED_ROUTES) {
      await test.step(`${role} ${allowed.includes(role) ? "CAN" : "cannot"} access ${path}`, async () => {
        const response = await page.goto(path, { waitUntil: "networkidle" });
        expect(response?.status() ?? 0, `${path} crashed for ${role}`).toBeLessThan(500);
        const denied = page.getByText(DENIED_TEXT);

        if (allowed.includes(role)) {
          await expect(denied, `${role} should have access to ${path} but got the denial message`).toHaveCount(0);
        } else {
          await expect(denied, `${role} should be BLOCKED from ${path} but the page rendered`).toBeVisible();
        }
      });
    }

    for (const path of OPEN_ROUTES) {
      await test.step(`${role} can access open route ${path}`, async () => {
        const response = await page.goto(path, { waitUntil: "networkidle" });
        expect(response?.status() ?? 0, `${path} crashed for ${role}`).toBeLessThan(500);
        await expect(page.getByText(DENIED_TEXT), `${path} is meant to be open to every role, but blocked ${role}`).toHaveCount(0);
      });
    }
  });
}

test("every demo account actually logs in", async ({ page }) => {
  for (const role of ALL_ROLES) {
    await loginAs(page, role);
    await expect(page).not.toHaveURL(/\/login/);
    // Guards against a demo seed drifting (wrong password, deactivated account)
    // silently turning every "blocked" assertion above into a false pass because
    // loginAs itself never got the staff member logged in.
  }
});

test("an unauthenticated visitor is redirected to /login from a protected route", async ({ page, context }) => {
  await context.clearCookies();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});
