-- Phase 2V: AI-assisted copy drafts and manually verified campaign revenue attribution.
ALTER TABLE "CustomerCampaign" ADD COLUMN "aiDraftText" TEXT, ADD COLUMN "aiLanguage" TEXT, ADD COLUMN "aiTone" TEXT, ADD COLUMN "aiGeneratedAt" TIMESTAMP(3);
CREATE TABLE "CustomerCampaignConversion" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"campaignId" TEXT NOT NULL,"recipientId" TEXT NOT NULL,"customerId" TEXT NOT NULL,
 "orderId" TEXT,"saleId" TEXT,"revenueAmount" DOUBLE PRECISION NOT NULL,"currency" TEXT NOT NULL,"attributionBasis" TEXT NOT NULL,
 "note" TEXT,"attributedById" TEXT NOT NULL,"attributedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CustomerCampaignConversion_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "CustomerCampaignConversion_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "CustomerCampaignConversion_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CustomerCampaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "CustomerCampaignConversion_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "CustomerCampaignRecipient"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "CustomerCampaignConversion_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "CustomerCampaignConversion_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "CustomerCampaignConversion_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CustomerCampaignConversion_orderId_key" ON "CustomerCampaignConversion"("orderId");
CREATE UNIQUE INDEX "CustomerCampaignConversion_saleId_key" ON "CustomerCampaignConversion"("saleId");
CREATE INDEX "CustomerCampaignConversion_businessId_campaignId_attributedAt_idx" ON "CustomerCampaignConversion"("businessId","campaignId","attributedAt");
CREATE INDEX "CustomerCampaignConversion_businessId_customerId_idx" ON "CustomerCampaignConversion"("businessId","customerId");
