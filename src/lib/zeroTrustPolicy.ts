export type ZeroTrustEvidence = {
  authenticatedSession: boolean;
  activeStaff: boolean;
  tenantContextMatches: boolean;
  privilegedRoleAuthorized: boolean;
  sharedTenantScopeTestsPresent: boolean;
  liveTwoTenantProbeExecuted: boolean;
  publicRouteAuditCompleted: boolean;
  sessionRevocationProbeExecuted: boolean;
};

export type ZeroTrustCheck = {
  key: string;
  status: "PASS" | "FAIL" | "REVIEW";
  detail: string;
};

export function evaluateZeroTrust(evidence: ZeroTrustEvidence): {
  status: "BLOCKED" | "NEEDS_REVIEW" | "PASS";
  checks: ZeroTrustCheck[];
  checksPassed: number;
  checksFailed: number;
  checksReview: number;
} {
  const checks: ZeroTrustCheck[] = [
    { key: "AUTHENTICATED_SESSION", status: evidence.authenticatedSession ? "PASS" : "FAIL", detail: "A valid signed staff session is required." },
    { key: "ACTIVE_STAFF_ACCOUNT", status: evidence.activeStaff ? "PASS" : "FAIL", detail: "The staff account must still exist and be active." },
    { key: "TENANT_CONTEXT_MATCH", status: evidence.tenantContextMatches ? "PASS" : "FAIL", detail: "Cookie-derived tenant identity must match the refreshed session tenant." },
    { key: "PRIVILEGED_ROLE_GATE", status: evidence.privilegedRoleAuthorized ? "PASS" : "FAIL", detail: "Security administration requires Owner or Admin permissions." },
    { key: "SHARED_TENANT_SCOPE_REGRESSION", status: evidence.sharedTenantScopeTestsPresent ? "PASS" : "FAIL", detail: "Shared tenant-scope regression suite must be present." },
    { key: "LIVE_TWO_TENANT_PROBE", status: evidence.liveTwoTenantProbeExecuted ? "PASS" : "REVIEW", detail: "A disposable two-business database probe is required before claiming cross-tenant isolation is verified." },
    { key: "PUBLIC_ROUTE_TENANT_AUDIT", status: evidence.publicRouteAuditCompleted ? "PASS" : "REVIEW", detail: "Every public, webhook and cron route must be reviewed for explicit tenant resolution." },
    { key: "SESSION_REVOCATION_PROBE", status: evidence.sessionRevocationProbeExecuted ? "PASS" : "REVIEW", detail: "Session expiry, deactivation and revocation behaviour must be exercised in integration tests." },
  ];
  const checksPassed = checks.filter((x) => x.status === "PASS").length;
  const checksFailed = checks.filter((x) => x.status === "FAIL").length;
  const checksReview = checks.filter((x) => x.status === "REVIEW").length;
  return {
    status: checksFailed ? "BLOCKED" : checksReview ? "NEEDS_REVIEW" : "PASS",
    checks,
    checksPassed,
    checksFailed,
    checksReview,
  };
}
