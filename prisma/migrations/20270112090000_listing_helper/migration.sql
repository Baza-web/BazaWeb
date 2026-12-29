-- CreateEnum
CREATE TYPE "HelpSource" AS ENUM ('PLAN', 'GIFT', 'EXTRA');

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "helpAskedAt" TIMESTAMP(3),
ADD COLUMN     "helpExtra" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ListingHelp" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "itemId" TEXT,
    "month" TEXT NOT NULL,
    "source" "HelpSource" NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "words" JSONB,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListingHelp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListingHelp_businessId_month_source_idx" ON "ListingHelp"("businessId", "month", "source");

-- CreateIndex
CREATE INDEX "ListingHelp_itemId_idx" ON "ListingHelp"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "ListingHelp_businessId_key_key" ON "ListingHelp"("businessId", "key");

-- AddForeignKey
ALTER TABLE "ListingHelp" ADD CONSTRAINT "ListingHelp_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingHelp" ADD CONSTRAINT "ListingHelp_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

