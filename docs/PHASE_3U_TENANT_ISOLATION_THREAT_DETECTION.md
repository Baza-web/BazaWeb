# Phase 3U — Automated Tenant Isolation Verification, API Authorization Testing & Security Threat Detection

## Delivered
- Adds `TenantIsolationVerificationRun` and `SecurityThreatFinding` models with migration `20261228470000_tenant_security_threat_detection`.
- Extracts Prisma tenant scoping declarations to `src/lib/tenantSecurityPolicy.ts` and uses the same declarations from `src/lib/db.ts`.
- Adds automated tenant policy regression tests at `tests/security/tenant-policy.test.ts`.
- Adds Owner/Admin-only `GET/POST /api/security/threats`.
- Adds `/security/threats` workspace showing policy declarations, scan history, repeated denied/failed security event indicators and severity counts.
- Scanner checks the last 24 hours of recorded security audit events; repeated denied/failed events are grouped by actor and persisted as business-scoped findings.
- Scan runs record policy checks and explicitly mark no-context route review and real two-tenant database probes as REVIEW, not PASS.

## What the in-app scan verifies
- Shared Prisma policy declares Business as the only explicitly unscoped model.
- Shared policy includes read, aggregate, update and delete operations.
- Shared policy includes create, bulk create and upsert operations.
- Current session is authenticated and Owner/Admin authorized before scans or reads.
- Recent security review events can be analysed for repeated denials/failures within this business.

## Important limits
- This is policy regression and audit-event threat indication, not a penetration test.
- It does not execute adversarial cross-tenant queries or prove row-level isolation in a two-business database.
- It does not statically inspect every API route/server action for authorization; route-level authorization coverage remains a separate test project.
- Prisma tenant extension intentionally allows no-cookie queries to run without automatic scope for public/webhook flows. Those handlers must resolve the tenant and explicitly constrain every query; this scanner marks this category REVIEW.
- A DENIED/FAILED event pattern is a signal for human investigation, not proof of malicious activity.
- No automated account lockout, session revocation, IP blocking or production remediation is triggered.
- Security findings are operational records, not compliance certification.

## Required staging verification
1. Apply migration `20261228470000_tenant_security_threat_detection` and regenerate Prisma Client.
2. Run `npm run test:security` and full CI.
3. Provision two disposable businesses with isolated records. Authenticate as each tenant and attempt cross-tenant read/update/delete by foreign IDs across core and Phase 2/3 resources.
4. Test unauthenticated webhook, cron and public routes with identifiers belonging to both tenants.
5. Verify Owner/Admin can scan and non-privileged roles receive 403; unauthenticated users receive 401.
6. Seed repeated denied/failed audit events and verify findings are tenant-scoped and grouped correctly.
7. Review route-level authorization coverage, backups, rollback and staging logs before production approval.

## Verification status
Implementation files were committed and re-fetched. Tests were authored and included in the existing test glob; they have not been executed here. Migration is unapplied, Prisma Client has not been regenerated, and no Prisma validation, TypeScript, lint, build, CI, staging or production run is confirmed.


## Phase 3U hardening update
- Extracted the tenant-scope transformation into the pure `applyTenantScope` function; the Prisma extension and regression tests now use the same implementation.
- Verified tenant identity is applied last on read/update/delete selectors, create payloads, bulk-create payloads and the create branch of upserts. A caller-supplied foreign `businessId` cannot override the verified request tenant in these scoped operations.
- Added regression cases for all declared where-scoped operations, single create, array and object bulk-create forms, upsert, Business exemption, and deliberate no-context behavior.
- The tests assert that the helper does not mutate the original Prisma argument object.

## Remaining verification gates
- The regression tests are authored but must run in CI; no passing result is claimed until the workflow reports success.
- The tests above verify the shared scope transformation, not a live two-tenant database. A disposable two-business integration suite is still required to prove cross-tenant read/update/delete denial against the actual schema and database.
- Every public, webhook and cron route that can run without a session still requires a route-by-route tenant-resolution review. The no-context path intentionally remains caller-owned and is not safe by itself.
- API/server-action authorization coverage, session revocation tests, and staging validation remain outstanding.
