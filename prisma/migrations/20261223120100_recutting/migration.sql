-- CreateEnum
CREATE TYPE "ServicePartyKind" AS ENUM ('CUTTER', 'LAB');

-- CreateEnum
CREATE TYPE "CustodyJobStatus" AS ENUM ('OUT', 'RECEIVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "holderServicePartyId" TEXT;

-- CreateTable
CREATE TABLE "ServiceParty" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "kind" "ServicePartyKind" NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceParty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecutJob" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "jobNumber" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "cutterId" TEXT NOT NULL,
    "status" "CustodyJobStatus" NOT NULL DEFAULT 'OUT',
    "sentAt" TIMESTAMP(3) NOT NULL,
    "weightSent" DOUBLE PRECISION NOT NULL,
    "expectedReturnAt" TIMESTAMP(3),
    "sendNote" TEXT,
    "receivedAt" TIMESTAMP(3),
    "weightReceived" DOUBLE PRECISION,
    "weightLost" DOUBLE PRECISION,
    "weightOverrideReason" TEXT,
    "receiveNote" TEXT,
    "fee" DOUBLE PRECISION,
    "feePaid" BOOLEAN NOT NULL DEFAULT false,
    "feeRecordedAt" TIMESTAMP(3),
    "feePaidAt" TIMESTAMP(3),
    "costBefore" DOUBLE PRECISION,
    "costAfter" DOUBLE PRECISION,
    "feeJournalEntryId" TEXT,
    "feePaymentJournalEntryId" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelNote" TEXT,
    "sentById" TEXT NOT NULL,
    "receivedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecutJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceParty_businessId_kind_active_idx" ON "ServiceParty"("businessId", "kind", "active");

-- CreateIndex
CREATE INDEX "RecutJob_businessId_status_sentAt_idx" ON "RecutJob"("businessId", "status", "sentAt");

-- CreateIndex
CREATE INDEX "RecutJob_itemId_status_idx" ON "RecutJob"("itemId", "status");

-- CreateIndex
CREATE INDEX "RecutJob_cutterId_idx" ON "RecutJob"("cutterId");

-- CreateIndex
CREATE UNIQUE INDEX "RecutJob_businessId_jobNumber_key" ON "RecutJob"("businessId", "jobNumber");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_holderServicePartyId_fkey" FOREIGN KEY ("holderServicePartyId") REFERENCES "ServiceParty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceParty" ADD CONSTRAINT "ServiceParty_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecutJob" ADD CONSTRAINT "RecutJob_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecutJob" ADD CONSTRAINT "RecutJob_cutterId_fkey" FOREIGN KEY ("cutterId") REFERENCES "ServiceParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecutJob" ADD CONSTRAINT "RecutJob_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecutJob" ADD CONSTRAINT "RecutJob_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecutJob" ADD CONSTRAINT "RecutJob_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

