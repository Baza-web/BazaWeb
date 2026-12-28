import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateZeroTrust } from "../../src/lib/zeroTrustPolicy";

const verifiedEvidence = {
  authenticatedSession: true,
  activeStaff: true,
  tenantContextMatches: true,
  privilegedRoleAuthorized: true,
  sharedTenantScopeTestsPresent: true,
  liveTwoTenantProbeExecuted: false,
  publicRouteAuditCompleted: false,
  sessionRevocationProbeExecuted: false,
};

test("zero-trust policy blocks any missing identity, active-account, tenant or role control", () => {
  for (const key of ["authenticatedSession","activeStaff","tenantContextMatches","privilegedRoleAuthorized","sharedTenantScopeTestsPresent"] as const) {
    const result = evaluateZeroTrust({ ...verifiedEvidence, [key]: false });
    assert.equal(result.status, "BLOCKED", key);
    assert.ok(result.checks.some((check) => check.status === "FAIL" && check.key));
  }
});

test("zero-trust policy never calls unexecuted integration probes a pass", () => {
  const result = evaluateZeroTrust(verifiedEvidence);
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.equal(result.checksReview, 3);
  assert.equal(result.checksFailed, 0);
  assert.ok(result.checks.filter((check) => check.status === "REVIEW").every((check) => check.key));
});

test("zero-trust policy passes only when all required evidence is present", () => {
  const result = evaluateZeroTrust({
    ...verifiedEvidence,
    liveTwoTenantProbeExecuted: true,
    publicRouteAuditCompleted: true,
    sessionRevocationProbeExecuted: true,
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.checksReview, 0);
  assert.equal(result.checksFailed, 0);
});

test("security management APIs use the tenant-bound session gate", () => {
  for (const path of [
    "src/app/api/security/audit/route.ts",
    "src/app/api/security/threats/route.ts",
    "src/app/api/security/zero-trust/route.ts",
  ]) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /requireTenantSession/, path);
    assert.doesNotMatch(source, /requireSession\s*\(/, path);
  }
});
