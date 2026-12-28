-- Phase 2T: explicit channel identity links, append-only consent history and staff lifecycle tasks.
CREATE TYPE "CustomerChannel" AS ENUM ('POS','WHATSAPP','EMAIL','SHOPIFY','SELL_ANYTHING','OTHER');
CREATE TYPE "CustomerConsentPurpose" AS ENUM ('SERVICE','MARKETING');
CREATE TYPE "CustomerConsentStatus" AS ENUM ('GRANTED','WITHDRAWN');
CREATE TYPE "CustomerLifecycleTaskStatus" AS ENUM ('OPEN','COMPLETED','CANCELLED');

CREATE TABLE "CustomerChannelIdentity" (
 "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
 "channel" "CustomerChannel" NOT NULL, "externalId" TEXT,
 "normalizedPhone" TEXT, "normalizedEmail" TEXT, "displayLabel" TEXT,
 "verified" BOOLEAN NOT NULL DEFAULT false, "linkedById" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "CustomerChannelIdentity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CustomerChannelIdentity_businessId_channel_externalId_key" ON "CustomerChannelIdentity"("businessId","channel","externalId");
CREATE INDEX "CustomerChannelIdentity_businessId_customerId_idx" ON "CustomerChannelIdentity"("businessId","customerId");
CREATE INDEX "CustomerChannelIdentity_businessId_normalizedPhone_idx" ON "CustomerChannelIdentity"("businessId","normalizedPhone");
CREATE INDEX "CustomerChannelIdentity_businessId_normalizedEmail_idx" ON "CustomerChannelIdentity"("businessId","normalizedEmail");
ALTER TABLE "CustomerChannelIdentity" ADD CONSTRAINT "CustomerChannelIdentity_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerChannelIdentity" ADD CONSTRAINT "CustomerChannelIdentity_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "CustomerConsentEvent" (
 "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
 "channel" "CustomerChannel" NOT NULL, "purpose" "CustomerConsentPurpose" NOT NULL,
 "status" "CustomerConsentStatus" NOT NULL, "source" TEXT NOT NULL, "evidenceRef" TEXT NOT NULL,
 "capturedAt" TIMESTAMP(3) NOT NULL, "recordedById" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "CustomerConsentEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CustomerConsentEvent_businessId_customerId_channel_purpose_createdAt_idx" ON "CustomerConsentEvent"("businessId","customerId","channel","purpose","createdAt");
ALTER TABLE "CustomerConsentEvent" ADD CONSTRAINT "CustomerConsentEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerConsentEvent" ADD CONSTRAINT "CustomerConsentEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "CustomerLifecycleTask" (
 "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "customerId" TEXT NOT NULL,
 "channel" "CustomerChannel" NOT NULL, "purpose" "CustomerConsentPurpose" NOT NULL DEFAULT 'MARKETING',
 "title" TEXT NOT NULL, "note" TEXT, "dueAt" TIMESTAMP(3),
 "status" "CustomerLifecycleTaskStatus" NOT NULL DEFAULT 'OPEN',
 "createdById" TEXT NOT NULL, "completedById" TEXT, "completedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "CustomerLifecycleTask_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CustomerLifecycleTask_businessId_status_dueAt_idx" ON "CustomerLifecycleTask"("businessId","status","dueAt");
CREATE INDEX "CustomerLifecycleTask_businessId_customerId_idx" ON "CustomerLifecycleTask"("businessId","customerId");
ALTER TABLE "CustomerLifecycleTask" ADD CONSTRAINT "CustomerLifecycleTask_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerLifecycleTask" ADD CONSTRAINT "CustomerLifecycleTask_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
