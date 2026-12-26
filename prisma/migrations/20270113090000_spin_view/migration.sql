-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "spinFiles" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "spinFull" BOOLEAN NOT NULL DEFAULT false;

