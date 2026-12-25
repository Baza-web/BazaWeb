-- CreateEnum
CREATE TYPE "MarketStatus" AS ENUM ('WAITING', 'APPROVED', 'HIDDEN');

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "gemLicence" TEXT,
ADD COLUMN     "marketDecidedAt" TIMESTAMP(3),
ADD COLUMN     "marketDecidedByEmail" TEXT,
ADD COLUMN     "marketNote" TEXT,
ADD COLUMN     "marketStatus" "MarketStatus" NOT NULL DEFAULT 'APPROVED';

-- CreateIndex
CREATE INDEX "Business_marketStatus_idx" ON "Business"("marketStatus");

