-- CreateTable
CREATE TABLE "ShopifySalesLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecretEnc" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "readTo" TIMESTAMP(3),
    "noBuyers" BOOLEAN NOT NULL DEFAULT false,
    "runningSince" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "problem" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifySalesLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyOrder" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "orderedAt" TIMESTAMP(3) NOT NULL,
    "currency" TEXT NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "pieces" DOUBLE PRECISION NOT NULL,
    "delivery" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "received" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "refunded" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cancelledAt" TIMESTAMP(3),
    "payWays" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fromMarket" BOOLEAN NOT NULL DEFAULT false,
    "buyerName" TEXT,
    "buyerPhone" TEXT,
    "note" TEXT,
    "lines" JSONB NOT NULL,
    "saleId" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,
    "okState" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopifyOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopifySalesLink_businessId_key" ON "ShopifySalesLink"("businessId");

-- CreateIndex
CREATE INDEX "ShopifySalesLink_branchId_idx" ON "ShopifySalesLink"("branchId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyOrder_saleId_key" ON "ShopifyOrder"("saleId");

-- CreateIndex
CREATE INDEX "ShopifyOrder_businessId_orderedAt_idx" ON "ShopifyOrder"("businessId", "orderedAt");

-- CreateIndex
CREATE INDEX "ShopifyOrder_dismissedById_idx" ON "ShopifyOrder"("dismissedById");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyOrder_businessId_shopifyId_key" ON "ShopifyOrder"("businessId", "shopifyId");

-- AddForeignKey
ALTER TABLE "ShopifySalesLink" ADD CONSTRAINT "ShopifySalesLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifySalesLink" ADD CONSTRAINT "ShopifySalesLink_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyOrder" ADD CONSTRAINT "ShopifyOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyOrder" ADD CONSTRAINT "ShopifyOrder_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyOrder" ADD CONSTRAINT "ShopifyOrder_dismissedById_fkey" FOREIGN KEY ("dismissedById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

