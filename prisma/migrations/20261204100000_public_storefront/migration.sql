-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "storefrontEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "whatsappContactNumber" TEXT;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "featuredOnline" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "onlineDescription" TEXT;
