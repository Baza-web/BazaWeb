-- CreateEnum
CREATE TYPE "BoothStoneStatus" AS ENUM ('OUT', 'SOLD', 'RETURNED');

-- AlterEnum
ALTER TYPE "ItemStatus" ADD VALUE 'AT_BOOTH';

-- AlterEnum
ALTER TYPE "StockHolderType" ADD VALUE 'BOOTH';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StockMovementType" ADD VALUE 'SENT_TO_BOOTH';
ALTER TYPE "StockMovementType" ADD VALUE 'BACK_FROM_BOOTH';

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "boothId" TEXT;

-- CreateTable
CREATE TABLE "Booth" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "place" TEXT,
    "currency" TEXT NOT NULL,
    "startsOn" TIMESTAMP(3),
    "endsOn" TIMESTAMP(3),
    "notes" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Booth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoothStone" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "boothId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "BoothStoneStatus" NOT NULL DEFAULT 'OUT',
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMP(3),

    CONSTRAINT "BoothStone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Booth_businessId_closedAt_idx" ON "Booth"("businessId", "closedAt");

-- CreateIndex
CREATE INDEX "Booth_branchId_idx" ON "Booth"("branchId");

-- CreateIndex
CREATE INDEX "BoothStone_inventoryItemId_status_idx" ON "BoothStone"("inventoryItemId", "status");

-- CreateIndex
CREATE INDEX "BoothStone_businessId_idx" ON "BoothStone"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "BoothStone_boothId_inventoryItemId_key" ON "BoothStone"("boothId", "inventoryItemId");

-- CreateIndex
CREATE INDEX "Sale_boothId_idx" ON "Sale"("boothId");

-- AddForeignKey
ALTER TABLE "Booth" ADD CONSTRAINT "Booth_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booth" ADD CONSTRAINT "Booth_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booth" ADD CONSTRAINT "Booth_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoothStone" ADD CONSTRAINT "BoothStone_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoothStone" ADD CONSTRAINT "BoothStone_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoothStone" ADD CONSTRAINT "BoothStone_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE SET NULL ON UPDATE CASCADE;

