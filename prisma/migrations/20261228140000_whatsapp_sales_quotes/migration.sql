CREATE TYPE "WhatsAppSalesConversationStatus" AS ENUM ('OPEN','HUMAN_HANDOFF','CLOSED');
CREATE TYPE "JewelleryWhatsAppQuoteStatus" AS ENUM ('DRAFT','SENT','ACCEPTED','DECLINED','EXPIRED','CONVERTED');
CREATE TABLE "WhatsAppSalesConversation" (
"id" TEXT NOT NULL,
"businessId" TEXT NOT NULL,
"phoneE164" TEXT NOT NULL,
"customerName" TEXT,
"preferredLanguage" TEXT NOT NULL DEFAULT 'auto',
"status" "WhatsAppSalesConversationStatus" NOT NULL DEFAULT 'OPEN',
"messages" JSONB NOT NULL,
"lastInboundAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"lastOutboundAt" TIMESTAMP(3),
"humanHandoffReason" TEXT,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "WhatsAppSalesConversation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppSalesConversation_businessId_phoneE164_key" ON "WhatsAppSalesConversation"("businessId","phoneE164");
CREATE INDEX "WhatsAppSalesConversation_businessId_status_lastInboundAt_idx" ON "WhatsAppSalesConversation"("businessId","status","lastInboundAt");
ALTER TABLE "WhatsAppSalesConversation" ADD CONSTRAINT "WhatsAppSalesConversation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "JewelleryWhatsAppQuote" (
"id" TEXT NOT NULL,
"businessId" TEXT NOT NULL,
"costingId" TEXT NOT NULL,
"orderId" TEXT NOT NULL,
"customerName" TEXT,
"customerPhone" TEXT NOT NULL,
"currency" TEXT NOT NULL,
"quantity" INTEGER NOT NULL,
"unitPrice" DOUBLE PRECISION NOT NULL,
"totalPrice" DOUBLE PRECISION NOT NULL,
"tokenHash" TEXT NOT NULL,
"status" "JewelleryWhatsAppQuoteStatus" NOT NULL DEFAULT 'DRAFT',
"expiresAt" TIMESTAMP(3) NOT NULL,
"sentAt" TIMESTAMP(3),
"acceptedAt" TIMESTAMP(3),
"declinedAt" TIMESTAMP(3),
"convertedAt" TIMESTAMP(3),
"convertedById" TEXT,
"createdById" TEXT NOT NULL,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "JewelleryWhatsAppQuote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "JewelleryWhatsAppQuote_orderId_key" ON "JewelleryWhatsAppQuote"("orderId");
CREATE UNIQUE INDEX "JewelleryWhatsAppQuote_tokenHash_key" ON "JewelleryWhatsAppQuote"("tokenHash");
CREATE INDEX "JewelleryWhatsAppQuote_businessId_status_createdAt_idx" ON "JewelleryWhatsAppQuote"("businessId","status","createdAt");
CREATE INDEX "JewelleryWhatsAppQuote_customerPhone_status_idx" ON "JewelleryWhatsAppQuote"("customerPhone","status");
ALTER TABLE "JewelleryWhatsAppQuote" ADD CONSTRAINT "JewelleryWhatsAppQuote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryWhatsAppQuote" ADD CONSTRAINT "JewelleryWhatsAppQuote_costingId_fkey" FOREIGN KEY ("costingId") REFERENCES "JewelleryCosting"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryWhatsAppQuote" ADD CONSTRAINT "JewelleryWhatsAppQuote_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
