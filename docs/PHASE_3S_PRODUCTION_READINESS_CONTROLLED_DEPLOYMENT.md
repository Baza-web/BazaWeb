# Phase 3S — Production Readiness, System Integration Testing & Controlled Deployment

## Purpose
Phase 3S establishes repeatable release gates for BazaWeb. It does not declare the accumulated feature set production-ready and it does not deploy or activate external services.

## Delivered in this phase
- GitHub Actions workflow: `.github/workflows/production-readiness.yml`.
- CI gates: locked dependency installation, Prisma schema validation, Prisma Client generation, clean PostgreSQL migration deployment, TypeScript checking, linting and production build.
- CI uses an isolated PostgreSQL 16 service and a CI-only authentication secret. No production credentials are required.
- Readiness probe: `GET /api/health/ready`. It returns HTTP 200 only when the application can execute a database query; otherwise HTTP 503. It reveals no connection details or exception messages.
- Release checklist and staged deployment/rollback guidance.

## Release policy
1. A green CI run is necessary but not sufficient for release.
2. Review migration SQL and backup/restore procedures before applying migrations to any non-disposable database.
3. Deploy to staging first. Use staging-only credentials and provider test modes.
4. Run tenant isolation, RBAC, authentication/session, webhook signature, idempotency, retry, refund, financial reconciliation, inventory and order lifecycle tests.
5. Verify background jobs, OAuth refresh, webhook delivery, error handling and recovery.
6. Run a business-owner acceptance checklist for each module.
7. Back up production database and uploaded assets; confirm restore and rollback procedures.
8. Release in small, reversible batches. Monitor errors, database health and financial variances after each release.
9. Enable live external writes, scheduled jobs and autonomous actions only after separate approval and tested kill switches.

## CI behavior
The workflow runs on pull requests targeting `main` or `master`, pushes to those branches and `feature/**`, and manual dispatch. It runs:
- `npm ci`
- `npx prisma validate`
- `npx prisma generate`
- `npx prisma migrate deploy` against a clean disposable PostgreSQL database
- `npx tsc --noEmit`
- `npm run lint`
- `npm run build`

A failure blocks the workflow. A successful CI run does not prove external credentials, OAuth grants, live webhooks, production data, financial correctness or third-party platform behavior.

## Readiness endpoint
- `GET /api/health/ready`
- HTTP 200: `{ status: "ready", checks: { database: "ok" }, checkedAt }`
- HTTP 503: `{ status: "not_ready", checks: { database: "unavailable" }, checkedAt }`
- Response is non-cacheable and contains no internal error details.
- This is a database readiness check, not a full dependency or provider health audit.

## Manual staging test matrix
- Authentication: valid, expired, revoked and cross-tenant sessions.
- Tenant boundaries: read/write isolation across two businesses for every new and modified model.
- RBAC: Owner, Admin, Manager, Accountant, Sales, Creative and Craftsman least-privilege cases.
- Migrations: clean install, upgrade from a production-like snapshot, backup, restore and rollback rehearsal.
- Shopify: invalid HMAC, duplicate webhook, retry after failure, out-of-order refund, repeated refund, cancellation, partial refund and amount mismatch.
- Marketing: consent enforcement, holdout suppression, duplicate deliveries, attribution evidence and currency boundaries.
- Content: provider OAuth expiry, refresh failure, scheduled publish failure, retry and platform-specific payload validation.
- Finance: order vs payment vs refund vs POS vs ledger vs gross-profit reconciliation; no cross-currency arithmetic without FX.
- Operations: queue failure, timeout, rate limit, provider outage, observability and safe recovery.

## Current release status at implementation time
- Workflow and readiness endpoint are committed, but GitHub Actions execution has not yet been observed.
- No local TypeScript, lint, Prisma validation, migration deployment, build or automated tests were run by this implementation.
- No staging or production deployment was performed.
- The accumulated PR is large and remains draft; review and split into smaller release units before production.
- Do not infer 100% completion from phase count or CI success alone.
