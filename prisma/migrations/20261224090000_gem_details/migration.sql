-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "color" TEXT,
ADD COLUMN     "dimensionsMm" TEXT,
ADD COLUMN     "origin" TEXT,
ADD COLUMN     "treatment" TEXT;

-- AlterTable
ALTER TABLE "LabelTemplate" ADD COLUMN     "showGemDetails" BOOLEAN NOT NULL DEFAULT false;

