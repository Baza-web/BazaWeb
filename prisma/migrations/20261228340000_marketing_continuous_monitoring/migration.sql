-- Phase 3F: continuous marketing monitoring, anomaly incidents and run audit
CREATE TABLE "MarketingMonitoringPolicy" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"enabled" BOOLEAN NOT NULL DEFAULT false,"spendSpikePercent" DOUBLE PRECISION NOT NULL DEFAULT 50,
"revenueDropPercent" DOUBLE PRECISION NOT NULL DEFAULT 30,"staleSyncHours" INTEGER NOT NULL DEFAULT 36,"updatedById" TEXT NOT NULL,
"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "MarketingMonitoringPolicy_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingMonitoringIncident" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"dedupeKey" TEXT NOT NULL,"type" TEXT NOT NULL,"severity" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'OPEN',
"provider" TEXT,"campaignExternalId" TEXT,"campaignName" TEXT,"currency" TEXT,"title" TEXT NOT NULL,"description" TEXT NOT NULL,"evidenceJson" JSONB NOT NULL,
"recommendedAction" TEXT NOT NULL,"acknowledgedById" TEXT,"acknowledgedAt" TIMESTAMP(3),"resolvedById" TEXT,"resolvedAt" TIMESTAMP(3),
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "MarketingMonitoringIncident_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingMonitoringRun" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"status" TEXT NOT NULL,"incidentsCreated" INTEGER NOT NULL DEFAULT 0,"incidentsUpdated" INTEGER NOT NULL DEFAULT 0,
"scannedRecords" INTEGER NOT NULL DEFAULT 0,"startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"finishedAt" TIMESTAMP(3),"errorMessage" TEXT,
CONSTRAINT "MarketingMonitoringRun_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "MarketingMonitoringPolicy_businessId_key" ON "MarketingMonitoringPolicy"("businessId");
CREATE UNIQUE INDEX "MarketingMonitoringIncident_businessId_dedupeKey_key" ON "MarketingMonitoringIncident"("businessId","dedupeKey");
CREATE INDEX "MarketingMonitoringIncident_businessId_status_createdAt_idx" ON "MarketingMonitoringIncident"("businessId","status","createdAt");
CREATE INDEX "MarketingMonitoringIncident_businessId_severity_createdAt_idx" ON "MarketingMonitoringIncident"("businessId","severity","createdAt");
CREATE INDEX "MarketingMonitoringRun_businessId_startedAt_idx" ON "MarketingMonitoringRun"("businessId","startedAt");
ALTER TABLE "MarketingMonitoringPolicy" ADD CONSTRAINT "MarketingMonitoringPolicy_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingMonitoringIncident" ADD CONSTRAINT "MarketingMonitoringIncident_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingMonitoringRun" ADD CONSTRAINT "MarketingMonitoringRun_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
