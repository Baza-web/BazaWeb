# Phase 3W — Autonomous Cross-Tenant Attack Simulation, Full API Authorization Coverage & Security Release Certification

## Purpose
Phase 3W adds a repeatable security release gate to the BazaWeb application. It strengthens the shared staff session boundary, adds synthetic cross-tenant attack simulation against the exact tenant-scope transformation used by the Prisma extension, inventories API route authorization contracts in CI, and creates a release certification workspace.

No destructive testing is performed against production data. All in-app attack scenarios use synthetic tenant and record identifiers.

## Delivered

### 1. Shared authenticated-session tenant binding
- Strengthens `requireSession()` in `src/lib/auth.ts`.
- A session is rejected unless the staff record exists, is active, and its persisted `businessId` exactly matches the signed session tenant.
- The cookie-derived tenant is independently required and compared to the refreshed session tenant.
- Every API route and server action already using `requireSession()` inherits this stronger tenant identity boundary without needing a route-by-route rewrite.
- `requireTenantSession()` remains the explicit stronger-named gate for security-control APIs.

### 2. Synthetic cross-tenant attack simulation
- Adds `src/lib/securityReleasePolicy.ts`.
- Uses the same `applyTenantScope()` function consumed by the Prisma query extension.
- Simulates foreign-tenant read, list, aggregate, update, delete, bulk-delete, create, bulk-create, bulk-create-and-return and upsert attempts.
- Attacker-controlled `businessId` selectors and create payloads must be overwritten with the synthetic authenticated tenant.
- Every scenario returns explicit PASS/FAIL evidence.
- This is a policy-layer simulation, not a live database penetration test. A disposable two-business PostgreSQL integration probe remains mandatory for certification.

### 3. Full API authorization inventory in CI
- Adds `tests/security/cross-tenant-attack.test.ts`.
- Recursively inventories every `src/app/api/**/route.ts` file in the repository.
- Authenticated routes must contain a recognized session gate and a recognizable role/ownership authorization predicate.
- Public routes must be present in an exact-path allowlist with documented authentication rationale and source evidence markers (e.g. provider signatures, opaque hashed tokens, dedicated cron secrets or signed OAuth state).
- Unknown routes, missing authorization markers, missing public-route evidence, and stale allowlist entries fail the security test.
- The test is included automatically by the existing `npm run test:security` glob and runs in the production-readiness GitHub Actions workflow.

### 4. Security release certification policy and workspace
- Adds `POST /api/security/release-certification` and `GET /api/security/release-certification`.
- Adds Owner/Admin-only workspace at `/security/release-certification`.
- Runs synthetic attacks and stores tenant-scoped evidence in the existing `TenantIsolationVerificationRun` model.
- Records a security audit event for each run.
- The certification policy requires all independent release gates:
  1. Synthetic attack simulation.
  2. Full API authorization inventory.
  3. Green security regression CI.
  4. Prisma schema/migration validation.
  5. Session expiry, revocation and role-change integration tests.
  6. Public webhook/cron/OAuth tenant-resolution review.
  7. Staging security and business-owner acceptance.
  8. Backup, restore and rollback rehearsal.
  9. Disposable two-tenant database attack probe.
- Missing evidence remains REVIEW and keeps the release blocked. The in-app endpoint does not self-certify CI, database, public-route or staging tests.
- Adds navigation links from threat detection and zero-trust workspaces.

### 5. Tests
- Adds policy-layer adversarial cases for foreign tenant reads, lists, aggregates, updates, deletes, bulk deletes, creates, bulk creates, bulk create-and-return and upserts.
- Adds source regression coverage for the shared staff/tenant identity check.
- Adds route inventory and public-route contract checks.
- Adds release-certification tests proving incomplete evidence cannot produce CERTIFIED.

## Security boundaries
- Synthetic simulation never connects to or mutates production tenant records.
- A policy-level PASS is not proof that the deployed database, every Prisma operation, raw SQL query, external connector or legacy endpoint is secure.
- The route scanner is a static authorization inventory, not a semantic proof that every handler scopes every query correctly.
- Public, webhook and cron handlers remain unauthenticated by staff cookies where appropriate; they must enforce provider signature, opaque capability token or dedicated scheduler secret and explicitly scope data to the resolved business.
- The Prisma extension's no-session behavior remains caller-owned for public flows. Public-route review and the two-business database probe are required before certification.
- No account lockout, IP blocking, automatic session revocation, production configuration change or live customer-data attack is performed.
- No new Prisma migration is required; Phase 3U's verification-run and security-audit models are reused.

## Verification and release status
- Implementation and test files are committed to the existing feature branch.
- GitHub Actions must complete the Prisma validate/generate/migrate, TypeScript, lint, security regression and production build steps before CI can be considered green.
- The route inventory may reveal legacy routes requiring remediation; the test is intentionally fail-closed.
- No live two-tenant PostgreSQL attack probe, full session revocation integration test, staging acceptance, backup restoration or production deployment is claimed by this implementation.
- Phase 3W is implementation-complete only after CI confirms the route inventory and tests. Production release certification remains NOT_CERTIFIED until every independent evidence gate above passes.
