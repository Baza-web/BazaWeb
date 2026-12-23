-- CreateEnum
CREATE TYPE "LabelLayout" AS ENUM ('QR_LEFT', 'QR_TOP');

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "labelTemplatesSeeded" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "qrShowPrice" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "QRCode" ADD COLUMN     "inventoryItemId" TEXT;

-- CreateTable
CREATE TABLE "LabelTemplate" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "widthMm" DOUBLE PRECISION NOT NULL,
    "heightMm" DOUBLE PRECISION NOT NULL,
    "layout" "LabelLayout" NOT NULL DEFAULT 'QR_LEFT',
    "qrSizeMm" DOUBLE PRECISION NOT NULL,
    "paddingMm" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "fontSizePt" DOUBLE PRECISION NOT NULL DEFAULT 6,
    "showBusinessName" BOOLEAN NOT NULL DEFAULT false,
    "showItemName" BOOLEAN NOT NULL DEFAULT true,
    "showSku" BOOLEAN NOT NULL DEFAULT true,
    "showGemstoneType" BOOLEAN NOT NULL DEFAULT true,
    "showCaratWeight" BOOLEAN NOT NULL DEFAULT true,
    "showMetal" BOOLEAN NOT NULL DEFAULT false,
    "showPrice" BOOLEAN NOT NULL DEFAULT false,
    "twoPanel" BOOLEAN NOT NULL DEFAULT false,
    "panelWidthMm" DOUBLE PRECISION,
    "panelGapMm" DOUBLE PRECISION,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabelTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabelTemplate_businessId_idx" ON "LabelTemplate"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "LabelTemplate_businessId_name_key" ON "LabelTemplate"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "QRCode_inventoryItemId_key" ON "QRCode"("inventoryItemId");

-- AddForeignKey
ALTER TABLE "LabelTemplate" ADD CONSTRAINT "LabelTemplate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

