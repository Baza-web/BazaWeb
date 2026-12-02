-- CreateEnum
CREATE TYPE "ConnectedPlatform" AS ENUM ('INSTAGRAM', 'FACEBOOK', 'PINTEREST', 'SHOPIFY');

-- AlterEnum
ALTER TYPE "SocialPlatform" ADD VALUE 'PINTEREST';

-- AlterTable
ALTER TABLE "SocialPost" ADD COLUMN     "publishedToPinterestAt" TIMESTAMP(3),
ADD COLUMN     "pinterestPinId" TEXT;

-- CreateTable
CREATE TABLE "BrandSocialAccount" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "platform" "ConnectedPlatform" NOT NULL,
    "accessTokenEncrypted" TEXT NOT NULL,
    "externalAccountId" TEXT NOT NULL,
    "connectedByEmail" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,

    CONSTRAINT "BrandSocialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrandSocialAccount_brandId_platform_key" ON "BrandSocialAccount"("brandId", "platform");

-- CreateIndex
CREATE INDEX "BrandSocialAccount_businessId_idx" ON "BrandSocialAccount"("businessId");

-- AddForeignKey
ALTER TABLE "BrandSocialAccount" ADD CONSTRAINT "BrandSocialAccount_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandSocialAccount" ADD CONSTRAINT "BrandSocialAccount_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
