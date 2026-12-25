-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "marketPayoutEnc" TEXT;

-- AlterTable
ALTER TABLE "MarketOrder" ADD COLUMN     "cardCost" DOUBLE PRECISION,
ADD COLUMN     "cardRate" DOUBLE PRECISION,
ADD COLUMN     "commission" DOUBLE PRECISION,
ADD COLUMN     "commissionRate" DOUBLE PRECISION,
ADD COLUMN     "payAmount" DOUBLE PRECISION,
ADD COLUMN     "payCurrency" TEXT,
ADD COLUMN     "payDraftId" TEXT,
ADD COLUMN     "payMadeAt" TIMESTAMP(3),
ADD COLUMN     "payOrderName" TEXT,
ADD COLUMN     "payProblem" TEXT,
ADD COLUMN     "payUrl" TEXT,
ADD COLUMN     "refundedAt" TIMESTAMP(3),
ADD COLUMN     "shopPaidAmount" DOUBLE PRECISION,
ADD COLUMN     "shopPaidAt" TIMESTAMP(3),
ADD COLUMN     "shopPaidHow" TEXT,
ADD COLUMN     "shopShare" DOUBLE PRECISION,
ADD COLUMN     "throughUs" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "MarketCheckout" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "on" BOOLEAN NOT NULL DEFAULT false,
    "commission" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "commissionPaying" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "cardRate" DOUBLE PRECISION NOT NULL DEFAULT 5.5,
    "storeDomain" TEXT,
    "clientId" TEXT,
    "clientSecretEnc" TEXT,
    "storeName" TEXT,
    "currency" TEXT,
    "connectedAt" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "problem" TEXT,
    "turnedOnAt" TIMESTAMP(3),
    "turnedOnByEmail" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_payDraftId_key" ON "MarketOrder"("payDraftId");

-- CreateIndex
CREATE INDEX "MarketOrder_throughUs_shopPaidAt_idx" ON "MarketOrder"("throughUs", "shopPaidAt");

