-- DropIndex
DROP INDEX "ShopifyShelf_businessId_key";

-- DropIndex
DROP INDEX "ShopifyStone_businessId_idx";

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "marketAbout" TEXT,
ADD COLUMN     "marketLogoUrl" TEXT,
ADD COLUMN     "marketName" TEXT,
ADD COLUMN     "marketOn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "marketSlug" TEXT;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "choiceNames" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "choicePrices" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[];

-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "brandId" TEXT;

-- AlterTable
ALTER TABLE "ShopifyShelf" ADD COLUMN     "brandId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Brand_marketSlug_key" ON "Brand"("marketSlug");

-- CreateIndex
CREATE INDEX "MarketOrder_brandId_idx" ON "MarketOrder"("brandId");

-- CreateIndex
CREATE INDEX "ShopifyShelf_brandId_idx" ON "ShopifyShelf"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyShelf_businessId_store_collection_key" ON "ShopifyShelf"("businessId", "store", "collection");

-- CreateIndex
CREATE INDEX "ShopifyStone_businessId_productId_idx" ON "ShopifyStone"("businessId", "productId");

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyShelf" ADD CONSTRAINT "ShopifyShelf_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

