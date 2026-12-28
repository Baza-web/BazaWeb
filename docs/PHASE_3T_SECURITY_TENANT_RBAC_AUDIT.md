# Phase 3T — Automated Security, Tenant Isolation, RBAC & Compliance Audit Centre

## Delivered
- Adds tenant-scoped `SecurityAuditEvent` model and migration `20261228460000_security_audit_events`.
- Adds append-oriented audit writer in `src/lib/securityAudit.ts`; hashes source IP before persistence and truncates user-agent values.
- Adds Owner/Admin-only API at `/api/security/audit`:
  - GET: returns the current business's recent audit events, a limited staff access inventory, branch references and computed RBAC role matrix.
  - POST: records a documented security review outcome with a reason.
- Adds Owner/Admin-only workspace at `/security/audit` with staff roles/branch assignments, configured role permission matrix and latest security review events.
- Adds deterministic role permission matrix to `src/lib/rbac.ts`.
- Adds Node test-runner RBAC regression tests in `tests/security/rbac.test.ts`, exposed as `npm run test:security` and included in production readiness CI.
- Adds no credentials, password hashes, banking fields, NIC, or other HR data to the audit workspace response.

## Access policy
- Security audit workspace and API are restricted to Owner/Admin through the existing `canManageStaff` predicate.
- All event and staff queries explicitly filter by authenticated `businessId`.
- Audit events are indexed by business/time, action/time, actor/time and resource.
- IP address is hashed with SHA-256 before storage; the raw IP is not retained in the new event model.
- The event API currently records security review entries. It is not a universal interceptor for every application action and must not be described as a complete audit trail.

## Security boundaries / known gaps
- RBAC matrix displays current centralized permission predicates. It does not prove every API route, server action or page uses those predicates correctly.
- Automated tests cover selected RBAC policy invariants only. They do not yet perform full route-level authorization or cross-tenant database attack tests.
- Existing Prisma tenant extension deliberately leaves queries unscoped when no tenant cookie context is present; unauthenticated webhook/public routes must continue to resolve and constrain their own tenant explicitly. A dedicated fail-closed audit of all such call sites remains required.
- No automatic detection of anomalous login patterns, session revocation dashboard, MFA enforcement, data-retention policy or external SIEM export is added.
- Audit records are append-oriented by application API; database administrators can still alter records. For tamper-evidence, add immutable external storage or signed hash chaining in a later phase.
- Compliance labels are operational review aids, not a certification or legal compliance attestation.

## Migration and verification
1. Apply `20261228460000_security_audit_events` in a disposable database first and regenerate Prisma Client.
2. Run `npm run test:security`.
3. Run Prisma validate/generate/migrate, TypeScript, lint and production build through CI.
4. Verify Owner/Admin access and 403 responses for all other roles.
5. Test two businesses and prove the security dashboard and API cannot read across tenant boundaries.
6. Review every public webhook, cron and unauthenticated route for explicit tenant resolution and scoped queries.
7. Confirm audit events cannot be listed across businesses and raw IP addresses are not stored.
8. Run staging tests before enabling production use.

## Verification status
Files were committed and re-fetched. Tests have been authored and wired into CI but have not been executed in this implementation. The migration has not been applied, Prisma Client has not been regenerated, and no Prisma validation, TypeScript, lint, build, CI run, staging or production deployment has been confirmed.
