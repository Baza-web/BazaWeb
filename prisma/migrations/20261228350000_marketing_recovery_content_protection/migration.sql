-- Phase 3G: governed recovery actions shared with the Content Engine
CREATE TABLE "MarketingRecoveryAction" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"incidentId" TEXT NOT NULL,"actionType" TEXT NOT NULL,"targetProvider" TEXT,"targetResourceId" TEXT,
"contentScope" TEXT,"rationale" TEXT NOT NULL,"checklist" JSONB NOT NULL,"status" TEXT NOT NULL DEFAULT 'PROPOSED',"createdById" TEXT NOT NULL,
"approvedById" TEXT,"approvedAt" TIMESTAMP(3),"completedById" TEXT,"completedAt" TIMESTAMP(3),"completionNote" TEXT,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "MarketingRecoveryAction_pkey" PRIMARY KEY ("id"));
CREATE INDEX "MarketingRecoveryAction_businessId_status_createdAt_idx" ON "MarketingRecoveryAction"("businessId","status","createdAt");
CREATE INDEX "MarketingRecoveryAction_incidentId_idx" ON "MarketingRecoveryAction"("incidentId");
ALTER TABLE "MarketingRecoveryAction" ADD CONSTRAINT "MarketingRecoveryAction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingRecoveryAction" ADD CONSTRAINT "MarketingRecoveryAction_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "MarketingMonitoringIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
