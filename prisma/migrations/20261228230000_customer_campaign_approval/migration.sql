-- Phase 2U: campaign planning and consent-gated approval snapshots. No dispatch tables or jobs.
CREATE TYPE "CustomerCampaignStatus" AS ENUM ('DRAFT','READY_FOR_APPROVAL','APPROVED','PAUSED','CANCELLED');
CREATE TYPE "CustomerCampaignRecipientStatus" AS ENUM ('ELIGIBLE','SUPPRESSED');
CREATE TABLE "CustomerCampaign" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "channel" "CustomerChannel" NOT NULL, "purpose" "CustomerConsentPurpose" NOT NULL DEFAULT 'MARKETING',
  "segmentKey" TEXT NOT NULL, "segmentDefinition" JSONB NOT NULL, "messageBody" TEXT NOT NULL,
  "templateName" TEXT, "templateLanguage" TEXT, "status" "CustomerCampaignStatus" NOT NULL DEFAULT 'DRAFT',
  "eligibleCount" INTEGER NOT NULL DEFAULT 0, "suppressedCount" INTEGER NOT NULL DEFAULT 0,
  "createdById" TEXT NOT NULL, "approvedById" TEXT, "approvedAt" TIMESTAMP(3), "scheduledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerCampaign_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerCampaign_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "CustomerCampaignRecipient" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "campaignId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
  "channel" "CustomerChannel" NOT NULL, "consentEventId" TEXT, "status" "CustomerCampaignRecipientStatus" NOT NULL,
  "suppressionReason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomerCampaignRecipient_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomerCampaignRecipient_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CustomerCampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CustomerCampaignRecipient_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CustomerCampaignRecipient_campaignId_customerId_key" ON "CustomerCampaignRecipient"("campaignId","customerId");
CREATE INDEX "CustomerCampaign_businessId_status_createdAt_idx" ON "CustomerCampaign"("businessId","status","createdAt");
CREATE INDEX "CustomerCampaignRecipient_businessId_customerId_channel_idx" ON "CustomerCampaignRecipient"("businessId","customerId","channel");
