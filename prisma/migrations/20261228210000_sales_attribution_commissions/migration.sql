-- Phase 2R: explicit salesperson credit and commission snapshots.
CREATE TYPE "CommissionEntryStatus" AS ENUM ('PENDING','APPROVED','PAID','VOID');

ALTER TABLE "JewelleryWhatsAppQuote" ADD COLUMN "salespersonId" TEXT;
CREATE INDEX "JewelleryWhatsAppQuote_salespersonId_idx" ON "JewelleryWhatsAppQuote"("salespersonId");
ALTER TABLE "JewelleryWhatsAppQuote" ADD CONSTRAINT "JewelleryWhatsAppQuote_salespersonId_fkey"
  FOREIGN KEY ("salespersonId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "SalesAttribution" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "salespersonId" TEXT NOT NULL,
  "quoteId" TEXT,
  "conversationId" TEXT,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "revenueAmount" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL,
  "attributedById" TEXT NOT NULL,
  "attributedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalesAttribution_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesAttribution_orderId_key" ON "SalesAttribution"("orderId");
CREATE UNIQUE INDEX "SalesAttribution_quoteId_key" ON "SalesAttribution"("quoteId");
CREATE INDEX "SalesAttribution_businessId_salespersonId_attributedAt_idx" ON "SalesAttribution"("businessId","salespersonId","attributedAt");
CREATE INDEX "SalesAttribution_businessId_currency_attributedAt_idx" ON "SalesAttribution"("businessId","currency","attributedAt");
ALTER TABLE "SalesAttribution"
 ADD CONSTRAINT "SalesAttribution_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "SalesAttribution_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "SalesAttribution_salespersonId_fkey" FOREIGN KEY ("salespersonId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "SalesAttribution_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "JewelleryWhatsAppQuote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "CommissionRule" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "ratePercent" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL,
  "salespersonId" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommissionRule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CommissionRule_businessId_active_idx" ON "CommissionRule"("businessId","active");
ALTER TABLE "CommissionRule"
 ADD CONSTRAINT "CommissionRule_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "CommissionRule_salespersonId_fkey" FOREIGN KEY ("salespersonId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "CommissionEntry" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "attributionId" TEXT NOT NULL,
  "salespersonId" TEXT NOT NULL,
  "ruleId" TEXT,
  "revenueAmount" DOUBLE PRECISION NOT NULL,
  "ratePercent" DOUBLE PRECISION NOT NULL,
  "commissionAmount" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL,
  "status" "CommissionEntryStatus" NOT NULL DEFAULT 'PENDING',
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "paidById" TEXT,
  "paidAt" TIMESTAMP(3),
  "paymentReference" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommissionEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CommissionEntry_attributionId_key" ON "CommissionEntry"("attributionId");
CREATE INDEX "CommissionEntry_businessId_salespersonId_status_idx" ON "CommissionEntry"("businessId","salespersonId","status");
CREATE INDEX "CommissionEntry_businessId_currency_createdAt_idx" ON "CommissionEntry"("businessId","currency","createdAt");
ALTER TABLE "CommissionEntry"
 ADD CONSTRAINT "CommissionEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "CommissionEntry_attributionId_fkey" FOREIGN KEY ("attributionId") REFERENCES "SalesAttribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "CommissionEntry_salespersonId_fkey" FOREIGN KEY ("salespersonId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT "CommissionEntry_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CommissionRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CommissionEntry" ADD COLUMN "voidReason" TEXT;
