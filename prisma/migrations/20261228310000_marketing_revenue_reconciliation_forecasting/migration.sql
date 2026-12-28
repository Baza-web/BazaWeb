-- Phase 3C: ERP revenue reconciliation, attribution credits and forecast snapshots
CREATE TABLE "MarketingRevenueReconciliation" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"source" TEXT NOT NULL,"externalReference" TEXT NOT NULL,"currency" TEXT NOT NULL,"importedAmount" DOUBLE PRECISION NOT NULL,
"saleId" TEXT,"orderId" TEXT,"verifiedRevenue" DOUBLE PRECISION,"paidAmount" DOUBLE PRECISION,"grossProfit" DOUBLE PRECISION,"status" TEXT NOT NULL DEFAULT 'PENDING',
"decisionNote" TEXT,"matchedById" TEXT,"matchedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "MarketingRevenueReconciliation_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingAttributionCredit" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"reconciliationId" TEXT NOT NULL,"campaignId" TEXT,"channel" TEXT NOT NULL,"model" TEXT NOT NULL,"creditedRevenue" DOUBLE PRECISION NOT NULL,"currency" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "MarketingAttributionCredit_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingGrowthForecast" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"currency" TEXT NOT NULL,"horizonDays" INTEGER NOT NULL,"forecastSpend" DOUBLE PRECISION NOT NULL,"forecastRevenue" DOUBLE PRECISION NOT NULL,"forecastGrossProfit" DOUBLE PRECISION,"confidenceLabel" TEXT NOT NULL,"method" TEXT NOT NULL,"evidenceJson" JSONB NOT NULL,"createdById" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "MarketingGrowthForecast_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "MarketingRevenueReconciliation_businessId_source_externalReference_key" ON "MarketingRevenueReconciliation"("businessId","source","externalReference");
CREATE INDEX "MarketingRevenueReconciliation_businessId_status_createdAt_idx" ON "MarketingRevenueReconciliation"("businessId","status","createdAt");
CREATE INDEX "MarketingRevenueReconciliation_businessId_saleId_idx" ON "MarketingRevenueReconciliation"("businessId","saleId");
CREATE INDEX "MarketingRevenueReconciliation_businessId_orderId_idx" ON "MarketingRevenueReconciliation"("businessId","orderId");
CREATE UNIQUE INDEX "MarketingAttributionCredit_reconciliationId_campaignId_model_key" ON "MarketingAttributionCredit"("reconciliationId","campaignId","model");
CREATE INDEX "MarketingAttributionCredit_businessId_channel_createdAt_idx" ON "MarketingAttributionCredit"("businessId","channel","createdAt");
CREATE INDEX "MarketingGrowthForecast_businessId_createdAt_idx" ON "MarketingGrowthForecast"("businessId","createdAt");
ALTER TABLE "MarketingRevenueReconciliation" ADD CONSTRAINT "MarketingRevenueReconciliation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingRevenueReconciliation" ADD CONSTRAINT "MarketingRevenueReconciliation_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingRevenueReconciliation" ADD CONSTRAINT "MarketingRevenueReconciliation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingAttributionCredit" ADD CONSTRAINT "MarketingAttributionCredit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingAttributionCredit" ADD CONSTRAINT "MarketingAttributionCredit_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "MarketingRevenueReconciliation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingGrowthForecast" ADD CONSTRAINT "MarketingGrowthForecast_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
