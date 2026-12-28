import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireTenantSession } from "@/lib/auth";
import { canManageStaff } from "@/lib/rbac";
import { runCrossTenantAttackSimulation, evaluateSecurityReleaseCertification } from "@/lib/securityReleasePolicy";
import { writeSecurityAuditEvent } from "@/lib/securityAudit";

export const runtime = "nodejs";

function errorResponse(error: unknown) {
  const unauthenticated = error instanceof Error && error.message === "UNAUTHENTICATED";
  return NextResponse.json(
    { error: unauthenticated ? "Authentication required." : "Unable to run security release validation." },
    { status: unauthenticated ? 401 : 500 },
  );
}

export async function GET() {
  try {
    const session = await requireTenantSession();
    if (!canManageStaff(session.roles)) return NextResponse.json({ error: "Owner/Admin security access required." }, { status: 403 });
    const runs = await db.tenantIsolationVerificationRun.findMany({
      where: { businessId: session.businessId },
      orderBy: { startedAt: "desc" },
      take: 30,
    });
    return NextResponse.json({ latest: runs[0] ?? null, runs });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST() {
  try {
    const session = await requireTenantSession();
    if (!canManageStaff(session.roles)) return NextResponse.json({ error: "Owner/Admin security access required." }, { status: 403 });

    const simulation = runCrossTenantAttackSimulation();
    const certification = evaluateSecurityReleaseCertification({
      crossTenantSimulationPassed: simulation.status === "PASS",
      fullApiRouteAuditPassed: false, // independently enforced by the repository CI route-inventory test
      securityRegressionCiPassed: false,
      prismaMigrationValidationPassed: false,
      sessionRevocationIntegrationPassed: false,
      publicWebhookAndCronAuditPassed: false,
      stagingAcceptancePassed: false,
      backupRestoreRollbackPassed: false,
      liveTwoTenantDatabaseProbePassed: false,
    });

    const run = await db.tenantIsolationVerificationRun.create({
      data: {
        businessId: session.businessId,
        status: simulation.status === "BLOCKED" ? "BLOCKED" : "NEEDS_REVIEW",
        checksPassed: simulation.checksPassed,
        checksFailed: simulation.checksFailed,
        findingsCount: simulation.checksFailed,
        summary: {
          phase: "3W",
          executionMode: "SYNTHETIC_POLICY_LAYER_ATTACK_SIMULATION",
          syntheticOnly: true,
          attackerTenant: "synthetic-attacker",
          victimTenant: "synthetic-victim",
          scenarios: simulation.scenarios,
          limitation: simulation.limitation,
          releaseCertification: certification,
        },
      },
    });

    await writeSecurityAuditEvent({
      businessId: session.businessId,
      actorStaffId: session.staffId,
      action: "CROSS_TENANT_ATTACK_SIMULATION",
      resourceType: "SECURITY_RELEASE_VALIDATION",
      resourceId: run.id,
      outcome: simulation.status === "PASS" ? "SUCCESS" : "FAILED",
      reason: "Synthetic tenant-policy attack simulation completed. Production release remains blocked pending independent CI, integration and staging evidence.",
      metadata: {
        scenarios: simulation.scenarios.length,
        checksPassed: simulation.checksPassed,
        checksFailed: simulation.checksFailed,
        certification: certification.status,
      },
    });

    return NextResponse.json({
      success: true,
      runId: run.id,
      simulation,
      certification,
      releaseBlocked: certification.releaseBlocked,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
