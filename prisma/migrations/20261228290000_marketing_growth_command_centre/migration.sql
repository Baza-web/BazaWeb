-- Phase 3A: marketing data ingestion and growth recommendations
CREATE TABLE "MarketingDataImport" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"source" TEXT NOT NULL,"metricType" TEXT NOT NULL,
 "externalReference" TEXT NOT NULL,"campaignExternalId" TEXT,"campaignName" TEXT,"channel" TEXT NOT NULL,
 "metricDate" TIMESTAMP(3) NOT NULL,"amount" DOUBLE PRECISION NOT NULL,"quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
 "currency" TEXT NOT NULL,"payloadHash" TEXT NOT NULL,"importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MarketingDataImport_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingGrowthRecommendation" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"periodStart" TIMESTAMP(3) NOT NULL,"periodEnd" TIMESTAMP(3) NOT NULL,
 "currency" TEXT NOT NULL,"sourceChannel" TEXT NOT NULL,"destinationChannel" TEXT NOT NULL,"recommendedAmount" DOUBLE PRECISION NOT NULL,
 "confidenceLabel" TEXT NOT NULL,"rationale" TEXT NOT NULL,"evidenceJson" JSONB NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',"createdById" TEXT NOT NULL,"decidedById" TEXT,
 "decidedAt" TIMESTAMP(3),"decisionNote" TEXT,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MarketingGrowthRecommendation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MarketingDataImport_businessId_source_externalReference_metricType_key" ON "MarketingDataImport"("businessId","source","externalReference","metricType");
CREATE INDEX "MarketingDataImport_businessId_source_metricDate_idx" ON "MarketingDataImport"("businessId","source","metricDate");
CREATE INDEX "MarketingDataImport_businessId_channel_metricDate_idx" ON "MarketingDataImport"("businessId","channel","metricDate");
CREATE INDEX "MarketingGrowthRecommendation_businessId_status_createdAt_idx" ON "MarketingGrowthRecommendation"("businessId","status","createdAt");
ALTER TABLE "MarketingDataImport" ADD CONSTRAINT "MarketingDataImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingGrowthRecommendation" ADD CONSTRAINT "MarketingGrowthRecommendation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
