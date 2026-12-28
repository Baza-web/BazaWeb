-- Phase 2Q: outbound execution, Meta template registry and delivery receipts.
ALTER TYPE "WhatsAppFollowUpStatus" ADD VALUE IF NOT EXISTS 'SENDING';
ALTER TYPE "WhatsAppFollowUpStatus" ADD VALUE IF NOT EXISTS 'SENT';
ALTER TYPE "WhatsAppFollowUpStatus" ADD VALUE IF NOT EXISTS 'FAILED';

ALTER TABLE "WhatsAppSalesConversation"
  ADD COLUMN "consentSource" TEXT,
  ADD COLUMN "consentEvidenceRef" TEXT,
  ADD COLUMN "consentCapturedAt" TIMESTAMP(3);

ALTER TABLE "WhatsAppFollowUp"
  ADD COLUMN "sentAt" TIMESTAMP(3),
  ADD COLUMN "providerMessageId" TEXT,
  ADD COLUMN "lastError" TEXT;
CREATE UNIQUE INDEX "WhatsAppFollowUp_providerMessageId_key" ON "WhatsAppFollowUp"("providerMessageId");

CREATE TABLE "WhatsAppMessageTemplate" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "category" TEXT NOT NULL,
  "components" JSONB NOT NULL DEFAULT '[]',
  "metaStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "verifiedAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppMessageTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppMessageTemplate_businessId_name_language_key" ON "WhatsAppMessageTemplate"("businessId","name","language");
CREATE INDEX "WhatsAppMessageTemplate_businessId_enabled_metaStatus_idx" ON "WhatsAppMessageTemplate"("businessId","enabled","metaStatus");
ALTER TABLE "WhatsAppMessageTemplate" ADD CONSTRAINT "WhatsAppMessageTemplate_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WhatsAppDeliveryLog" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "followUpId" TEXT NOT NULL,
  "attempt" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "providerMessageId" TEXT,
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "sentAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "rawStatus" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WhatsAppDeliveryLog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppDeliveryLog_providerMessageId_key" ON "WhatsAppDeliveryLog"("providerMessageId");
CREATE UNIQUE INDEX "WhatsAppDeliveryLog_followUpId_attempt_key" ON "WhatsAppDeliveryLog"("followUpId","attempt");
CREATE INDEX "WhatsAppDeliveryLog_businessId_status_createdAt_idx" ON "WhatsAppDeliveryLog"("businessId","status","createdAt");
ALTER TABLE "WhatsAppDeliveryLog"
  ADD CONSTRAINT "WhatsAppDeliveryLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "WhatsAppDeliveryLog_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "WhatsAppFollowUp"("id") ON DELETE CASCADE ON UPDATE CASCADE;
