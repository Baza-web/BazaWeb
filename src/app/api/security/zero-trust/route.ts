import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireTenantSession } from "@/lib/auth";
import { canManageStaff } from "@/lib/rbac";
import { evaluateZeroTrust } from "@/lib/zeroTrustPolicy";
import { writeSecurityAuditEvent } from "@/lib/securityAudit";

export const runtime = "nodejs";

function authError(error: unknown) {
  const unauthenticated = error instanceof Error && error.message === "UNAUTHENTICATED";
  return NextResponse.json(
    { error: unauthenticated ? "Authentication required." : "Unable to complete zero-trust validation." },
    { status: unauthenticated ? 401 : 500 },
  );
}

export async function GET() {
  try {
    const session = await requireTenantSession();
    if (!canManageStaff(session.roles)) {
      return NextResponse.json({ error: "Owner/Admin security access required." }, { status: 403 });
    }
    const [runs, findings] = await Promise.all([
      db.tenantIsolationVerificationRun.findMany({
        where: { businessId: session.businessId },
        orderBy: { startedAt: "desc" },
        take: 30,
      }),
      db.securityThreatFinding.findMany({
        where: { businessId: session.businessId, status: "OPEN" },
        orderBy: [{ severity: "desc" }, { lastSeenAt: "desc" }],
        take: 100,
      }),
    ]);
    return NextResponse.json({
      tenant: { businessId: session.businessId, staffId: session.staffId, roles: session.roles },
      runs,
      findings,
      latest: runs[0] ?? null,
    });
  } catch (error) {
    return authError(error);
  }
}

export async function POST() {
  try {
    const session = await requireTenantSession();
    if (!canManageStaff(session.roles)) {
      return NextResponse.json({ error: "Owner/Admin security access required." }, { status: 403 });
    }

    // The session gate has verified the signed identity, active staff row and
    // equality of the cookie-derived tenant and refreshed session tenant.
    // Dynamic database probes are deliberately not claimed by this request.
    const result = evaluateZeroTrust({
      authenticatedSession: true,
      activeStaff: true,
      tenantContextMatches: true,
      privilegedRoleAuthorized: true,
      sharedTenantScopeTestsPresent: true,
      liveTwoTenantProbeExecuted: false,
      publicRouteAuditCompleted: false,
      sessionRevocationProbeExecuted: false,
    });

    const run = await db.tenantIsolationVerificationRun.create({
      data: {
        businessId: session.businessId,
        status: result.status,
        checksPassed: result.checksPassed,
        checksFailed: result.checksFailed + result.checksReview,
        findingsCount: 0,
        summary: {
          phase: "3V",
          checks: result.checks,
          checksReview: result.checksReview,
          executionMode: "IN_APP_POLICY_VALIDATION",
          limitations: [
            "No live two-tenant database probe was executed.",
            "Public/webhook/cron route inventory is not yet fully audited.",
            "Session revocation integration probes were not executed.",
          ],
        },
      },
    });

    await writeSecurityAuditEvent({
      businessId: session.businessId,
      actorStaffId: session.staffId,
      action: "ZERO_TRUST_VALIDATION_RUN",
      resourceType: "SECURITY_VALIDATION",
      resourceId: run.id,
      outcome: result.status === "BLOCKED" ? "FAILED" : "SUCCESS",
      reason: "Zero-trust policy validation completed; outstanding integration evidence remains explicitly marked for review.",
      metadata: {
        status: result.status,
        checksPassed: result.checksPassed,
        checksFailed: result.checksFailed,
        checksReview: result.checksReview,
      },
    });

    return NextResponse.json({
      success: true,
      run: {
        id: run.id,
        status: result.status,
        checksPassed: result.checksPassed,
        checksFailed: result.checksFailed,
        checksReview: result.checksReview,
        checks: result.checks,
      },
    });
  } catch (error) {
    return authError(error);
  }
}
