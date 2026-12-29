-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'SHOPKEEPER';

-- AlterTable
ALTER TABLE "Staff" ADD COLUMN     "shopBrandId" TEXT;

-- CreateTable
CREATE TABLE "ShopInvite" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "ShopInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopInvite_businessId_idx" ON "ShopInvite"("businessId");

-- CreateIndex
CREATE INDEX "ShopInvite_brandId_idx" ON "ShopInvite"("brandId");

-- CreateIndex
CREATE INDEX "Staff_shopBrandId_idx" ON "Staff"("shopBrandId");

-- AddForeignKey
ALTER TABLE "Staff" ADD CONSTRAINT "Staff_shopBrandId_fkey" FOREIGN KEY ("shopBrandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopInvite" ADD CONSTRAINT "ShopInvite_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopInvite" ADD CONSTRAINT "ShopInvite_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

