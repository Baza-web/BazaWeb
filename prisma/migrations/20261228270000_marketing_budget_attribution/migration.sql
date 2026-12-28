-- Phase 2Y: marketing budget, spend and touchpoint intelligence
CREATE TABLE "MarketingSpendEntry" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "campaignId" TEXT,
  "channel" "CustomerChannel" NOT NULL,
  "source" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL,
  "spendDate" TIMESTAMP(3) NOT NULL,
  "externalReference" TEXT,
  "evidenceNote" TEXT,
  "recordedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingSpendEntry_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingBudgetAllocation" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "campaignId" TEXT,
  "channel" "CustomerChannel" NOT NULL,
  "name" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "budgetAmount" DOUBLE PRECISION NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PLANNED',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketingBudgetAllocation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "MarketingAttributionTouchpoint" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "campaignId" TEXT,
  "channel" "CustomerChannel" NOT NULL,
  "source" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "externalReference" TEXT,
  "verificationNote" TEXT,
  "verified" BOOLEAN NOT NULL DEFAULT false,
  "recordedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingAttributionTouchpoint_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MarketingSpendEntry_businessId_spendDate_channel_idx" ON "MarketingSpendEntry"("businessId","spendDate","channel");
CREATE INDEX "MarketingSpendEntry_businessId_campaignId_spendDate_idx" ON "MarketingSpendEntry"("businessId","campaignId","spendDate");
CREATE INDEX "MarketingBudgetAllocation_businessId_periodStart_periodEnd_channel_idx" ON "MarketingBudgetAllocation"("businessId","periodStart","periodEnd","channel");
CREATE INDEX "MarketingBudgetAllocation_businessId_campaignId_idx" ON "MarketingBudgetAllocation"("businessId","campaignId");
CREATE INDEX "MarketingAttributionTouchpoint_businessId_customerId_occurredAt_idx" ON "MarketingAttributionTouchpoint"("businessId","customerId","occurredAt");
CREATE INDEX "MarketingAttributionTouchpoint_businessId_campaignId_occurredAt_idx" ON "MarketingAttributionTouchpoint"("businessId","campaignId","occurredAt");
ALTER TABLE "MarketingSpendEntry" ADD CONSTRAINT "MarketingSpendEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingSpendEntry" ADD CONSTRAINT "MarketingSpendEntry_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingBudgetAllocation" ADD CONSTRAINT "MarketingBudgetAllocation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingBudgetAllocation" ADD CONSTRAINT "MarketingBudgetAllocation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingAttributionTouchpoint" ADD CONSTRAINT "MarketingAttributionTouchpoint_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingAttributionTouchpoint" ADD CONSTRAINT "MarketingAttributionTouchpoint_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingAttributionTouchpoint" ADD CONSTRAINT "MarketingAttributionTouchpoint_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
