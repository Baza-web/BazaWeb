-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "problemAt" TIMESTAMP(3),
ADD COLUMN     "problemClosedAt" TIMESTAMP(3),
ADD COLUMN     "problemText" TEXT;

