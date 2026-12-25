-- CreateEnum
CREATE TYPE "MarketOrderStatus" AS ENUM ('ASKED', 'COUNTERED', 'ACCEPTED', 'SENT', 'RECEIVED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MarketParty" AS ENUM ('BUYER', 'SELLER');

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "marketPayInfo" TEXT;

-- CreateTable
CREATE TABLE "MarketBuyer" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "passwordChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketBuyer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrder" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "businessId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "itemId" TEXT,
    "status" "MarketOrderStatus" NOT NULL DEFAULT 'ASKED',
    "isOffer" BOOLEAN NOT NULL,
    "itemName" TEXT NOT NULL,
    "itemSku" TEXT NOT NULL,
    "itemImage" TEXT,
    "askingPrice" DOUBLE PRECISION,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "deliveryCost" DOUBLE PRECISION,
    "payInfo" TEXT,
    "buyerName" TEXT NOT NULL,
    "buyerPhone" TEXT NOT NULL,
    "buyerCountry" TEXT NOT NULL,
    "buyerAddress" TEXT NOT NULL,
    "answerBy" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "buyerSaysPaidAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "sentHow" TEXT,
    "receivedAt" TIMESTAMP(3),
    "stockTakenAt" TIMESTAMP(3),
    "saleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrderNote" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "author" "MarketParty" NOT NULL,
    "event" BOOLEAN NOT NULL DEFAULT false,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketOrderNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketBuyer_email_key" ON "MarketBuyer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_number_key" ON "MarketOrder"("number");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_saleId_key" ON "MarketOrder"("saleId");

-- CreateIndex
CREATE INDEX "MarketOrder_businessId_status_idx" ON "MarketOrder"("businessId", "status");

-- CreateIndex
CREATE INDEX "MarketOrder_buyerId_createdAt_idx" ON "MarketOrder"("buyerId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketOrder_itemId_idx" ON "MarketOrder"("itemId");

-- CreateIndex
CREATE INDEX "MarketOrderNote_orderId_createdAt_idx" ON "MarketOrderNote"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketOrderNote_businessId_idx" ON "MarketOrderNote"("businessId");

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "MarketBuyer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrderNote" ADD CONSTRAINT "MarketOrderNote_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrderNote" ADD CONSTRAINT "MarketOrderNote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

