CREATE TABLE "CustomerCampaignExperiment" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"campaignId" TEXT NOT NULL,"name" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'RUNNING',"minimumSamplePerVariant" INTEGER NOT NULL DEFAULT 30,
 "confidenceThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0.95,"startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "endedAt" TIMESTAMP(3),"createdById" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "CustomerCampaignExperiment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CustomerCampaignExperimentVariant" (
 "id" TEXT NOT NULL,"experimentId" TEXT NOT NULL,"name" TEXT NOT NULL,"messageBody" TEXT NOT NULL,
 "emailSubject" TEXT,"templateName" TEXT,"templateLanguage" TEXT,"allocationWeight" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CustomerCampaignExperimentVariant_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CustomerCampaignExperimentAssignment" (
 "id" TEXT NOT NULL,"experimentId" TEXT NOT NULL,"variantId" TEXT NOT NULL,"recipientId" TEXT NOT NULL,
 "customerId" TEXT NOT NULL,"assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CustomerCampaignExperimentAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CustomerCampaignExperiment_campaignId_key" ON "CustomerCampaignExperiment"("campaignId");
CREATE INDEX "CustomerCampaignExperiment_businessId_status_createdAt_idx" ON "CustomerCampaignExperiment"("businessId","status","createdAt");
CREATE INDEX "CustomerCampaignExperimentVariant_experimentId_idx" ON "CustomerCampaignExperimentVariant"("experimentId");
CREATE UNIQUE INDEX "CustomerCampaignExperimentAssignment_experimentId_recipientId_key" ON "CustomerCampaignExperimentAssignment"("experimentId","recipientId");
CREATE INDEX "CustomerCampaignExperimentAssignment_experimentId_variantId_idx" ON "CustomerCampaignExperimentAssignment"("experimentId","variantId");
CREATE INDEX "CustomerCampaignExperimentAssignment_customerId_idx" ON "CustomerCampaignExperimentAssignment"("customerId");
ALTER TABLE "CustomerCampaignExperiment" ADD CONSTRAINT "CustomerCampaignExperiment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignExperimentVariant" ADD CONSTRAINT "CustomerCampaignExperimentVariant_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "CustomerCampaignExperiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignExperimentAssignment" ADD CONSTRAINT "CustomerCampaignExperimentAssignment_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "CustomerCampaignExperiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignExperimentAssignment" ADD CONSTRAINT "CustomerCampaignExperimentAssignment_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "CustomerCampaignExperimentVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignExperimentAssignment" ADD CONSTRAINT "CustomerCampaignExperimentAssignment_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "CustomerCampaignRecipient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
