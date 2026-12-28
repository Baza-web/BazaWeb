CREATE TABLE "SecurityThreatFinding" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "actorStaffId" TEXT,
 "findingKey" TEXT NOT NULL,
 "severity" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'OPEN',
 "title" TEXT NOT NULL,
 "description" TEXT NOT NULL,
 "evidence" JSONB,
 "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "occurrenceCount" INTEGER NOT NULL DEFAULT 1,
 "resolvedAt" TIMESTAMP(3),
 CONSTRAINT "SecurityThreatFinding_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TenantIsolationVerificationRun" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "status" TEXT NOT NULL,
 "checksPassed" INTEGER NOT NULL DEFAULT 0,
 "checksFailed" INTEGER NOT NULL DEFAULT 0,
 "findingsCount" INTEGER NOT NULL DEFAULT 0,
 "summary" JSONB NOT NULL,
 "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "completedAt" TIMESTAMP(3),
 CONSTRAINT "TenantIsolationVerificationRun_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SecurityThreatFinding_businessId_findingKey_key" ON "SecurityThreatFinding"("businessId","findingKey");
CREATE INDEX "SecurityThreatFinding_businessId_status_severity_lastSeenAt_idx" ON "SecurityThreatFinding"("businessId","status","severity","lastSeenAt");
CREATE INDEX "SecurityThreatFinding_businessId_actorStaffId_lastSeenAt_idx" ON "SecurityThreatFinding"("businessId","actorStaffId","lastSeenAt");
CREATE INDEX "TenantIsolationVerificationRun_businessId_startedAt_idx" ON "TenantIsolationVerificationRun"("businessId","startedAt");
ALTER TABLE "SecurityThreatFinding" ADD CONSTRAINT "SecurityThreatFinding_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SecurityThreatFinding" ADD CONSTRAINT "SecurityThreatFinding_actorStaffId_fkey" FOREIGN KEY ("actorStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TenantIsolationVerificationRun" ADD CONSTRAINT "TenantIsolationVerificationRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
