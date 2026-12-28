# Phase 3V — Autonomous Security Validation & Zero-Trust Enforcement Centre

## Purpose
Phase 3V strengthens protected security-management APIs with a tenant-bound session gate and adds an auditable zero-trust policy validation workspace. It is a control-plane foundation; it is not a penetration test, external SIEM, or proof that every application route is secure.

## Delivered
- Adds `requireTenantSession()` to `src/lib/auth.ts`.
  - Validates the signed session.
  - Confirms the staff record still exists and is active through the existing `requireSession()` path.
  - Independently resolves the tenant from the signed session cookie.
  - Requires the cookie-derived tenant to equal the refreshed session's `businessId`; otherwise returns the unauthenticated failure path.
- Applies the tenant-bound gate to the Owner/Admin security audit and threat-detection APIs.
- Adds pure zero-trust policy evaluation in `src/lib/zeroTrustPolicy.ts`.
- Adds Owner/Admin-only API:
  - `GET /api/security/zero-trust`: returns this tenant's validation history and open security findings.
  - `POST /api/security/zero-trust`: records a policy validation run using the existing `TenantIsolationVerificationRun` model.
- Adds workspace at `/security/zero-trust` with run control, check evidence, open findings and history.
- Links Zero-Trust Validation and Security/RBAC Audit workspaces from the existing threat detection page.
- Adds tests at `tests/security/zero-trust.test.ts` for fail-closed identity/tenant/role checks, explicit REVIEW status for unexecuted integration probes, all-evidence PASS semantics and tenant-bound security API gates.
- Existing `npm run test:security` already includes all `tests/security/*.test.ts`; CI step naming now reflects RBAC, tenant isolation and zero-trust regression coverage.
- No new database migration is required; Phase 3U's verification-run and security-finding records are reused.

## Validation semantics
- `PASS`: the specific evidence item was checked and satisfied.
- `FAIL`: a required identity, active-account, tenant-match, privileged-role or test-suite-presence gate failed.
- `REVIEW`: a dynamic integration test has not been executed. REVIEW is never silently counted as PASS.
- Overall status is `BLOCKED` if a required gate fails, `NEEDS_REVIEW` if no required gate fails but integration evidence remains outstanding, and `PASS` only when every listed evidence item is present.

## Important boundaries
- The in-app validation endpoint verifies the current caller's session/tenant/role gates and records known evidence. It does not execute live cross-tenant database attacks.
- The current policy runner explicitly leaves live two-tenant probes, complete public/webhook/cron tenant-resolution audit, and session-revocation integration probes at REVIEW.
- Presence of a regression test file is not the same as a passing CI run.
- Protected security APIs now use `requireTenantSession`; this does not automatically convert every legacy API route or server action in the application.
- Public, webhook and cron flows need route-specific signed request/provider verification and explicit tenant resolution. They must not be forced through a staff-cookie gate when they are designed to be unauthenticated.
- No account lockout, IP blocking, automatic session revocation, destructive test, or production configuration change is performed.
- The security dashboard is tenant-scoped; group-wide cross-tenant executive reporting requires a separately authorized central control-plane design and must not be implemented by weakening tenant isolation.

## Required release verification
1. Confirm GitHub Actions completes successfully for the commit containing Phase 3V.
2. Run the full Prisma validation, migration, TypeScript, lint, security tests and production build workflow.
3. Provision disposable Business A and Business B records in an isolated PostgreSQL database.
4. Authenticate as each business and attempt cross-tenant read, create, update, delete and upsert operations by foreign IDs.
5. Review every unauthenticated public, webhook and cron route for provider signature, tenant resolution, idempotency and tenant-scoped queries.
6. Exercise session expiry, inactive staff, role changes, logout/revocation and business switching.
7. Verify unauthenticated requests return 401 and non-Owner/Admin requests return 403 on security APIs.
8. Verify security records and validation history cannot be read across tenants.
9. Complete staging backup, restore, rollback and owner acceptance checks before any production release.

## Verification status
Implementation files have been committed to the existing feature branch and must be verified by GitHub Actions. No CI success, local test run, database attack simulation, staging deployment or production deployment is claimed by this documentation.
