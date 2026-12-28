import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { runCrossTenantAttackSimulation, evaluateSecurityReleaseCertification } from "../../src/lib/securityReleasePolicy";

const ROOT = process.cwd();
const API_ROOT = path.join(ROOT, "src/app/api");

const PUBLIC_ROUTE_EVIDENCE: Record<string, { reason: string; required: string[] }> = {
  "api/cron/render-videos/route.ts": { reason: "Scheduled worker protected by CRON_TOKEN.", required: ["CRON_TOKEN"] },
  "api/cron/sync-marketing-analytics/route.ts": { reason: "Scheduled worker protected by CRON_TOKEN.", required: ["CRON_TOKEN"] },
  "api/cron/sync-youtube-analytics/route.ts": { reason: "Scheduled worker protected by CRON_TOKEN.", required: ["CRON_TOKEN"] },
  "api/cron/upload-youtube-private/route.ts": { reason: "Scheduled worker protected by CRON_TOKEN.", required: ["CRON_TOKEN"] },
  "api/customer-campaigns/click/route.ts": { reason: "Public opaque campaign click token is hashed before lookup.", required: ["clickTokenHash", "createHash"] },
  "api/customer-campaigns/execute/route.ts": { reason: "Scheduled campaign executor requires a dedicated bearer secret.", required: ["CAMPAIGN_EXECUTION_CRON_SECRET", "authorization"] },
  "api/customer-campaigns/resend-webhook/route.ts": { reason: "Resend webhook uses Svix HMAC signature verification and timestamp freshness.", required: ["RESEND_WEBHOOK_SECRET", "timingSafeEqual"] },
  "api/customer-campaigns/unsubscribe/route.ts": { reason: "Public one-click unsubscribe uses an opaque hashed unsubscribe token.", required: ["unsubscribeTokenHash", "createHash"] },
  "api/health/ready/route.ts": { reason: "Read-only database readiness probe exposes only ready/unavailable status.", required: ["SELECT 1", "no-store"] },
  "api/integrations/sell-anything/jewellery-design/route.ts": { reason: "External integration verifies signed request body.", required: ["timingSafeEqual", "signature"] },
  "api/integrations/sell-anything/whatsapp-jewellery/route.ts": { reason: "External integration verifies signed request body.", required: ["timingSafeEqual", "signature"] },
  "api/public/jewellery-quote/route.ts": { reason: "Customer portal access requires an opaque quote token hash.", required: ["tokenHash", "createHash"] },
  "api/webhooks/shopify/route.ts": { reason: "Shopify webhook validates provider HMAC signature.", required: ["x-shopify-hmac-sha256", "timingSafeEqual"] },
  "api/whatsapp-sales/execute/route.ts": { reason: "Scheduled sales executor requires a dedicated bearer secret.", required: ["authorization", "Bearer "] },
  "api/whatsapp/webhook/route.ts": { reason: "Meta WhatsApp webhook verifies provider signature.", required: ["x-hub-signature-256", "WHATSAPP_APP_SECRET"] },
  "api/youtube/callback/route.ts": { reason: "OAuth callback validates signed, expiring state before resolving the business and brand.", required: ["jwtVerify", "state"] },
  "api/youtube/experiment-click/[code]/route.ts": { reason: "Public experiment redirect uses an opaque tracking code and HTTPS destination allow-check.", required: ["trackingCode", "https:"] },
  "api/creative/product-pipeline/costing/whatsapp-quote/route.ts": { reason: "Retired endpoint returns HTTP 410 and performs no data access or mutation.", required: ["410", "retired"] },
};

async function collectRoutes(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const found: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await collectRoutes(full));
    else if (entry.isFile() && entry.name === "route.ts") found.push(full);
  }
  return found;
}

test("every API route has an explicit session/RBAC gate or documented public authentication contract", async () => {
  const routes = await collectRoutes(API_ROOT);
  assert.ok(routes.length >= 70, `Expected at least 70 API routes, found ${routes.length}`);
  const failures: string[] = [];
  const usedPublic = new Set<string>();

  for (const absolute of routes) {
    const relative = path.relative(path.join(ROOT, "src/app"), absolute).split(path.sep).join("/");
    const source = await readFile(absolute, "utf8");
    const publicPolicy = PUBLIC_ROUTE_EVIDENCE[relative];

    if (publicPolicy) {
      usedPublic.add(relative);
      const missing = publicPolicy.required.filter((marker) => !source.toLowerCase().includes(marker.toLowerCase()));
      if (missing.length) failures.push(`${relative}: public route missing evidence markers: ${missing.join(", ")}`);
      continue;
    }

    if (!/require(?:Tenant)?Session\s*\(/.test(source)) {
      failures.push(`${relative}: no recognized authenticated-session gate or public-route contract`);
      continue;
    }
    if (!/(?:can[A-Z]\w*\s*\(|roles?\.includes\s*\(|session\.roles|session\.role\s*===)/.test(source)) {
      failures.push(`${relative}: no recognizable role/ownership authorization predicate; review route-level authorization`);
    }
  }

  const unused = Object.keys(PUBLIC_ROUTE_EVIDENCE).filter((route) => !usedPublic.has(route));
  if (unused.length) failures.push(`Public allowlist entries not present in repository: ${unused.join(", ")}`);
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("synthetic cross-tenant attack simulation blocks read, aggregate, update, delete, create and upsert attacks", () => {
  const result = runCrossTenantAttackSimulation();
  assert.equal(result.syntheticOnly, true);
  assert.equal(result.status, "PASS");
  assert.equal(result.checksFailed, 0);
  assert.ok(result.scenarios.length >= 9);
  assert.ok(result.scenarios.every((scenario) => scenario.passed), JSON.stringify(result.scenarios, null, 2));
});


test("the shared API session gate rejects mismatched staff and tenant identities", async () => {
  const authSource = await readFile(new URL("../../src/lib/auth.ts", import.meta.url), "utf8");
  assert.match(authSource, /staff\.businessId\s*!==\s*session\.businessId/);
  assert.match(authSource, /cookieTenantId\s*!==\s*refreshed\.businessId/);
  assert.match(authSource, /export async function requireTenantSession/);
});

test("security release certification remains blocked until every independent release gate is evidenced", () => {
  const pending = evaluateSecurityReleaseCertification({
    crossTenantSimulationPassed: true,
    fullApiRouteAuditPassed: true,
    securityRegressionCiPassed: false,
    prismaMigrationValidationPassed: false,
    sessionRevocationIntegrationPassed: false,
    publicWebhookAndCronAuditPassed: false,
    stagingAcceptancePassed: false,
    backupRestoreRollbackPassed: false,
    liveTwoTenantDatabaseProbePassed: false,
  });
  assert.equal(pending.status, "NOT_CERTIFIED");
  assert.equal(pending.releaseBlocked, true);
  assert.equal(pending.checksReview, 7);

  const certified = evaluateSecurityReleaseCertification({
    crossTenantSimulationPassed: true,
    fullApiRouteAuditPassed: true,
    securityRegressionCiPassed: true,
    prismaMigrationValidationPassed: true,
    sessionRevocationIntegrationPassed: true,
    publicWebhookAndCronAuditPassed: true,
    stagingAcceptancePassed: true,
    backupRestoreRollbackPassed: true,
    liveTwoTenantDatabaseProbePassed: true,
  });
  assert.equal(certified.status, "CERTIFIED");
  assert.equal(certified.releaseBlocked, false);
});
