-- Phase 2P: salesperson ownership, consent evidence and manager-approved follow-up drafts.
CREATE TYPE "WhatsAppFollowUpStatus" AS ENUM ('DRAFT','APPROVED','CANCELLED');

ALTER TABLE "WhatsAppSalesConversation"
  ADD COLUMN "assignedStaffId" TEXT,
  ADD COLUMN "assignedAt" TIMESTAMP(3),
  ADD COLUMN "assignedById" TEXT,
  ADD COLUMN "consentVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "consentVerifiedById" TEXT;

CREATE INDEX "WhatsAppSalesConversation_businessId_assignedStaffId_status_idx"
  ON "WhatsAppSalesConversation"("businessId","assignedStaffId","status");

ALTER TABLE "WhatsAppSalesConversation"
  ADD CONSTRAINT "WhatsAppSalesConversation_assignedStaffId_fkey"
    FOREIGN KEY ("assignedStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "WhatsAppSalesConversation_assignedById_fkey"
    FOREIGN KEY ("assignedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "WhatsAppSalesConversation_consentVerifiedById_fkey"
    FOREIGN KEY ("consentVerifiedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "WhatsAppFollowUp" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" "WhatsAppFollowUpStatus" NOT NULL DEFAULT 'DRAFT',
  "consentVerified" BOOLEAN NOT NULL DEFAULT false,
  "templateName" TEXT,
  "templateRequired" BOOLEAN NOT NULL DEFAULT false,
  "scheduledAt" TIMESTAMP(3),
  "createdById" TEXT NOT NULL,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppFollowUp_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WhatsAppFollowUp_businessId_status_createdAt_idx"
  ON "WhatsAppFollowUp"("businessId","status","createdAt");
CREATE INDEX "WhatsAppFollowUp_conversationId_status_idx"
  ON "WhatsAppFollowUp"("conversationId","status");

ALTER TABLE "WhatsAppFollowUp"
  ADD CONSTRAINT "WhatsAppFollowUp_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "WhatsAppFollowUp_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "WhatsAppSalesConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "WhatsAppFollowUp_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "WhatsAppFollowUp_approvedById_fkey"
    FOREIGN KEY ("approvedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
