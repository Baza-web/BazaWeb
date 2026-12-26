-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "deliveryPolicy" TEXT,
ADD COLUMN     "payWays" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "shopTerms" TEXT;

-- AlterTable
ALTER TABLE "MarketCheckout" ADD COLUMN     "payWays" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "planPayWays" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "deliveryPolicy" TEXT,
ADD COLUMN     "shopTerms" TEXT;

