ALTER TABLE "CustomerCampaign" ADD COLUMN "clickUrl" TEXT;
CREATE TABLE "CustomerCampaignDelivery" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "channel" "CustomerChannel" NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "providerMessageId" TEXT,
  "clickTokenHash" TEXT,
  "unsubscribeTokenHash" TEXT,
  "sentAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "clickedAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "errorMessage" TEXT,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CustomerCampaignDelivery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CustomerCampaignDelivery_recipientId_key" ON "CustomerCampaignDelivery"("recipientId");
CREATE UNIQUE INDEX "CustomerCampaignDelivery_providerMessageId_key" ON "CustomerCampaignDelivery"("providerMessageId");
CREATE UNIQUE INDEX "CustomerCampaignDelivery_clickTokenHash_key" ON "CustomerCampaignDelivery"("clickTokenHash");
CREATE UNIQUE INDEX "CustomerCampaignDelivery_unsubscribeTokenHash_key" ON "CustomerCampaignDelivery"("unsubscribeTokenHash");
CREATE INDEX "CustomerCampaignDelivery_businessId_campaignId_status_idx" ON "CustomerCampaignDelivery"("businessId","campaignId","status");
CREATE INDEX "CustomerCampaignDelivery_businessId_providerMessageId_idx" ON "CustomerCampaignDelivery"("businessId","providerMessageId");
ALTER TABLE "CustomerCampaignDelivery" ADD CONSTRAINT "CustomerCampaignDelivery_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignDelivery" ADD CONSTRAINT "CustomerCampaignDelivery_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignDelivery" ADD CONSTRAINT "CustomerCampaignDelivery_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "CustomerCampaignRecipient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerCampaignDelivery" ADD CONSTRAINT "CustomerCampaignDelivery_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
