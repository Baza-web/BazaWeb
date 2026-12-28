import { applyTenantScope } from "./tenantSecurityPolicy";

export type AttackScenario = {
  id: string;
  operation: string;
  description: string;
  passed: boolean;
  evidence: string;
};

const ATTACKER = "BAZA_SIMULATED_ATTACKER_TENANT";
const VICTIM = "BAZA_SIMULATED_VICTIM_TENANT";

/**
 * Exercises the same pure tenant-scope transformation used by the Prisma
 * extension. This is a policy-layer simulation using synthetic identifiers,
 * not a live database penetration test.
 */
export function runCrossTenantAttackSimulation() {
  const scenarios: AttackScenario[] = [];
  const add = (id: string, operation: string, description: string, args: Record<string, any>) => {
    const scoped = applyTenantScope("Order", operation, args, ATTACKER);
    const whereTenant = scoped.where?.businessId;
    const createTenant = scoped.create?.businessId;
    const dataTenant = Array.isArray(scoped.data)
      ? scoped.data.every((row: Record<string, unknown>) => row.businessId === ATTACKER)
      : scoped.data?.businessId;
    const passed =
      (operation === "create" ? dataTenant === ATTACKER :
      operation === "createMany" || operation === "createManyAndReturn" ? dataTenant === true :
      operation === "upsert" ? whereTenant === ATTACKER && createTenant === ATTACKER :
      whereTenant === ATTACKER);
    scenarios.push({
      id, operation, description, passed,
      evidence: passed
        ? "The attacker-controlled victim tenant selector/payload was overwritten with the authenticated attacker tenant."
        : "The tenant policy did not enforce the authenticated attacker tenant.",
    });
  };

  add("READ_FOREIGN_RECORD", "findUnique", "Attempt to read a victim order by its foreign record ID.", { where: { id: "synthetic-victim-order", businessId: VICTIM } });
  add("LIST_VICTIM_RECORDS", "findMany", "Attempt to list records belonging to the victim business.", { where: { businessId: VICTIM } });
  add("AGGREGATE_VICTIM_DATA", "aggregate", "Attempt to aggregate victim business financial/operational rows.", { where: { businessId: VICTIM } });
  add("UPDATE_FOREIGN_RECORD", "update", "Attempt to modify a victim order by foreign ID.", { where: { id: "synthetic-victim-order", businessId: VICTIM }, data: { status: "CANCELLED" } });
  add("DELETE_FOREIGN_RECORD", "delete", "Attempt to delete a victim order by foreign ID.", { where: { id: "synthetic-victim-order", businessId: VICTIM } });
  add("BULK_DELETE_VICTIM", "deleteMany", "Attempt a bulk deletion scoped to the victim business.", { where: { businessId: VICTIM } });
  add("CREATE_FOR_VICTIM", "create", "Attempt to create a record under the victim business.", { data: { businessId: VICTIM, orderNumber: "SYNTHETIC-ATTACK" } });
  add("BULK_CREATE_FOR_VICTIM", "createMany", "Attempt to bulk-create records under another business.", { data: [{ businessId: VICTIM }, { businessId: VICTIM }] });
  add("UPSERT_FOREIGN_RECORD", "upsert", "Attempt to upsert a victim record and create its fallback in the victim business.", {
    where: { id: "synthetic-victim-order", businessId: VICTIM },
    create: { businessId: VICTIM, orderNumber: "SYNTHETIC-UPSERT" },
    update: { status: "CANCELLED" },
  });

  const passed = scenarios.filter((scenario) => scenario.passed).length;
  const failed = scenarios.length - passed;
  return {
    status: failed === 0 ? "PASS" as const : "BLOCKED" as const,
    scenarios,
    checksPassed: passed,
    checksFailed: failed,
    syntheticOnly: true as const,
    limitation: "Policy-layer simulation only. A disposable two-business PostgreSQL integration probe is still required for release certification.",
  };
}

export type ReleaseEvidence = {
  crossTenantSimulationPassed: boolean;
  fullApiRouteAuditPassed: boolean;
  securityRegressionCiPassed: boolean;
  prismaMigrationValidationPassed: boolean;
  sessionRevocationIntegrationPassed: boolean;
  publicWebhookAndCronAuditPassed: boolean;
  stagingAcceptancePassed: boolean;
  backupRestoreRollbackPassed: boolean;
  liveTwoTenantDatabaseProbePassed: boolean;
};

export function evaluateSecurityReleaseCertification(evidence: ReleaseEvidence) {
  const labels: Record<keyof ReleaseEvidence, string> = {
    crossTenantSimulationPassed: "Synthetic cross-tenant attack simulation",
    fullApiRouteAuditPassed: "Full API authorization inventory",
    securityRegressionCiPassed: "Security regression CI",
    prismaMigrationValidationPassed: "Prisma schema and migration validation",
    sessionRevocationIntegrationPassed: "Session expiry, revocation and role-change integration tests",
    publicWebhookAndCronAuditPassed: "Public, webhook and cron authentication/tenant-resolution audit",
    stagingAcceptancePassed: "Staging security and business-owner acceptance",
    backupRestoreRollbackPassed: "Backup, restore and rollback rehearsal",
    liveTwoTenantDatabaseProbePassed: "Disposable two-tenant PostgreSQL attack probe",
  };
  const checks = (Object.keys(labels) as Array<keyof ReleaseEvidence>).map((key) => ({
    key,
    label: labels[key],
    status: evidence[key] ? "PASS" as const : "REVIEW" as const,
  }));
  const checksPassed = checks.filter((check) => check.status === "PASS").length;
  const checksReview = checks.length - checksPassed;
  return {
    status: checksReview === 0 ? "CERTIFIED" as const : "NOT_CERTIFIED" as const,
    checks,
    checksPassed,
    checksReview,
    releaseBlocked: checksReview > 0,
  };
}
