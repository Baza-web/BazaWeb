-- CreateTable
CREATE TABLE "ShopifyShelf" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "store" TEXT NOT NULL,
    "collection" TEXT NOT NULL,
    "collectionTitle" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "runningSince" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3),
    "problem" TEXT,
    "heldCount" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifyShelf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyStone" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "shelfId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "itemId" TEXT,
    "seen" JSONB NOT NULL,
    "doubts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "before" JSONB,
    "offAt" TIMESTAMP(3),
    "offWhy" TEXT,
    "offFrom" "ItemVisibility",
    "missedAt" TIMESTAMP(3),

    CONSTRAINT "ShopifyStone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyShelf_businessId_key" ON "ShopifyShelf"("businessId");

-- CreateIndex
CREATE INDEX "ShopifyShelf_active_idx" ON "ShopifyShelf"("active");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyStone_itemId_key" ON "ShopifyStone"("itemId");

-- CreateIndex
CREATE INDEX "ShopifyStone_businessId_idx" ON "ShopifyStone"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyStone_shelfId_variantId_key" ON "ShopifyStone"("shelfId", "variantId");

-- AddForeignKey
ALTER TABLE "ShopifyShelf" ADD CONSTRAINT "ShopifyShelf_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyShelf" ADD CONSTRAINT "ShopifyShelf_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyStone" ADD CONSTRAINT "ShopifyStone_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "ShopifyShelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyStone" ADD CONSTRAINT "ShopifyStone_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyStone" ADD CONSTRAINT "ShopifyStone_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

