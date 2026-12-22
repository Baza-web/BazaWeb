import { defineConfig } from "@playwright/test";
import fs from "node:fs";

// This sandbox ships a pre-installed Chromium outside the usual Playwright
// cache (see CLAUDE.md's environment notes) — use it when present so local
// runs don't need `playwright install`; CI has no such path, so it falls
// back to Playwright's own managed browser there.
const SANDBOX_CHROMIUM = "/opt/pw-browsers/chromium";
const hasSandboxChromium = fs.existsSync(SANDBOX_CHROMIUM);

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : "list",
  timeout: 30_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    launchOptions: hasSandboxChromium ? { executablePath: SANDBOX_CHROMIUM } : undefined,
  },
  // `next dev` compiles each route lazily on its first hit (5-8s+ per route —
  // see CLAUDE.md's "Known environment gotchas"), and a 7-role x 20-route
  // matrix run in parallel hits enough simultaneous cold compiles to produce
  // real navigation timeouts that look like RBAC failures but are purely
  // dev-mode compile contention. Testing against a production build removes
  // that failure mode entirely — every route is already compiled.
  webServer: {
    command: process.env.CI ? "npm run build && npm run start" : "npm run dev",
    url: "http://localhost:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
