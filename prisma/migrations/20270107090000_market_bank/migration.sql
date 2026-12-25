-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "marketPayoutAt" TIMESTAMP(3),
ADD COLUMN     "marketPayoutOkAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MarketCheckout" ADD COLUMN     "bankAuto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "bankAutoUpTo" DOUBLE PRECISION NOT NULL DEFAULT 300000,
ADD COLUMN     "bankCopyTo" TEXT,
ADD COLUMN     "bankEmail" TEXT,
ADD COLUMN     "bankFrom" TEXT,
ADD COLUMN     "newShopSales" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "payDays" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "bankAskedAt" TIMESTAMP(3),
ADD COLUMN     "bankAskedTo" TEXT,
ADD COLUMN     "bankProblem" TEXT;

