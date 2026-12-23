-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING', 'CREATED', 'SOLD', 'SALE_VOIDED', 'MEMO_OUT', 'MEMO_RETURNED', 'MEMO_SOLD', 'TRANSFER_SENT', 'TRANSFER_RECEIVED', 'TRANSFER_CANCELLED', 'REPAIR_IN', 'REPAIR_OUT', 'STATUS_CHANGED', 'SENT_TO_CUTTER', 'BACK_FROM_CUTTER', 'CUTTER_CANCELLED', 'SENT_TO_LAB', 'BACK_FROM_LAB', 'LAB_CANCELLED', 'CONSIGNED_IN', 'RETURNED_TO_OWNER', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "StockHolderType" AS ENUM ('SHOP', 'CUTTER', 'LAB', 'BROKER', 'BUYER', 'CUSTOMER', 'BRANCH_TRANSIT', 'REPAIR', 'SUPPLIER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ItemStatus" ADD VALUE 'WITH_CUTTER';
ALTER TYPE "ItemStatus" ADD VALUE 'AT_LAB';
ALTER TYPE "ItemStatus" ADD VALUE 'RETURNED_TO_OWNER';

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "holderType" "StockHolderType" NOT NULL,
    "holderName" TEXT,
    "holderBrokerId" TEXT,
    "holderCustomerId" TEXT,
    "holderSupplierId" TEXT,
    "holderBranchId" TEXT,
    "quantity" INTEGER,
    "caratBefore" DOUBLE PRECISION,
    "caratAfter" DOUBLE PRECISION,
    "amount" DOUBLE PRECISION,
    "amountIsCost" BOOLEAN NOT NULL DEFAULT false,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "sourceRef" TEXT,
    "note" TEXT,
    "staffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockMovement_itemId_occurredAt_idx" ON "StockMovement"("itemId", "occurredAt");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_occurredAt_idx" ON "StockMovement"("businessId", "occurredAt");

-- CreateIndex
CREATE INDEX "StockMovement_businessId_type_idx" ON "StockMovement"("businessId", "type");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_holderBrokerId_fkey" FOREIGN KEY ("holderBrokerId") REFERENCES "Broker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_holderCustomerId_fkey" FOREIGN KEY ("holderCustomerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_holderSupplierId_fkey" FOREIGN KEY ("holderSupplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_holderBranchId_fkey" FOREIGN KEY ("holderBranchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

