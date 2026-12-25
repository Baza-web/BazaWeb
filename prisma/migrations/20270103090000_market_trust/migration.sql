-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "marketCheckedAt" TIMESTAMP(3),
ADD COLUMN     "marketCheckedByEmail" TEXT,
ADD COLUMN     "marketChecks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "returnDays" INTEGER,
ADD COLUMN     "returnNote" TEXT,
ADD COLUMN     "returnShopPays" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "marketBlockedNote" TEXT;

-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "returnDays" INTEGER,
ADD COLUMN     "returnNote" TEXT,
ADD COLUMN     "returnShopPays" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "MarketReview" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "body" TEXT,
    "answer" TEXT,
    "answeredAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "hiddenByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketReport" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "itemId" TEXT,
    "itemName" TEXT NOT NULL,
    "itemSku" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "body" TEXT,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedByEmail" TEXT,

    CONSTRAINT "MarketReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketReview_orderId_key" ON "MarketReview"("orderId");

-- CreateIndex
CREATE INDEX "MarketReview_businessId_createdAt_idx" ON "MarketReview"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketReport_closedAt_createdAt_idx" ON "MarketReport"("closedAt", "createdAt");

-- CreateIndex
CREATE INDEX "MarketReport_businessId_idx" ON "MarketReport"("businessId");

-- CreateIndex
CREATE INDEX "MarketReport_itemId_idx" ON "MarketReport"("itemId");

-- AddForeignKey
ALTER TABLE "MarketReview" ADD CONSTRAINT "MarketReview_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketReview" ADD CONSTRAINT "MarketReview_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketReport" ADD CONSTRAINT "MarketReport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketReport" ADD CONSTRAINT "MarketReport_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

