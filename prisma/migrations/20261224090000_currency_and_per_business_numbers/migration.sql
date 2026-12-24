-- DropIndex
DROP INDEX "Account_code_key";

-- DropIndex
DROP INDEX "Brand_name_key";

-- DropIndex
DROP INDEX "BrokerMemo_memoNumber_key";

-- DropIndex
DROP INDEX "InventoryItem_sku_key";

-- DropIndex
DROP INDEX "JournalEntry_entryNumber_key";

-- DropIndex
DROP INDEX "Order_orderNumber_key";

-- DropIndex
DROP INDEX "PurchaseOrder_orderNumber_key";

-- DropIndex
DROP INDEX "Sale_invoiceNumber_key";

-- DropIndex
DROP INDEX "SupplyItem_sku_key";

-- DropIndex
DROP INDEX "Tour_internalCode_key";

-- DropIndex
DROP INDEX "WorkshopTool_toolId_key";

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'LKR';

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "priceCurrency" TEXT,
ADD COLUMN     "sellingPriceCurrency" DOUBLE PRECISION,
ADD COLUMN     "tradePriceCurrency" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "currency" TEXT,
ADD COLUMN     "discountInCurrency" DOUBLE PRECISION,
ADD COLUMN     "exchangeDifference" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "exchangeRate" DOUBLE PRECISION,
ADD COLUMN     "paidInCurrency" DOUBLE PRECISION,
ADD COLUMN     "taxInCurrency" DOUBLE PRECISION,
ADD COLUMN     "totalInCurrency" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "priceInCurrency" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "SalePayment" ADD COLUMN     "amountInCurrency" DOUBLE PRECISION,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "exchangeRate" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "ExchangeRateDay" (
    "day" DATE NOT NULL,
    "perUsd" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExchangeRateDay_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "BusinessExchangeRate" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "setById" TEXT,

    CONSTRAINT "BusinessExchangeRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BusinessExchangeRate_businessId_currency_key" ON "BusinessExchangeRate"("businessId", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "Account_businessId_code_key" ON "Account"("businessId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_businessId_name_key" ON "Brand"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerMemo_businessId_memoNumber_key" ON "BrokerMemo"("businessId", "memoNumber");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_businessId_sku_key" ON "InventoryItem"("businessId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_businessId_entryNumber_key" ON "JournalEntry"("businessId", "entryNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_businessId_orderNumber_key" ON "Order"("businessId", "orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_businessId_orderNumber_key" ON "PurchaseOrder"("businessId", "orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Sale_businessId_invoiceNumber_key" ON "Sale"("businessId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SupplyItem_businessId_sku_key" ON "SupplyItem"("businessId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "Tour_businessId_internalCode_key" ON "Tour"("businessId", "internalCode");

-- CreateIndex
CREATE UNIQUE INDEX "WorkshopTool_businessId_toolId_key" ON "WorkshopTool"("businessId", "toolId");

-- AddForeignKey
ALTER TABLE "BusinessExchangeRate" ADD CONSTRAINT "BusinessExchangeRate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessExchangeRate" ADD CONSTRAINT "BusinessExchangeRate_setById_fkey" FOREIGN KEY ("setById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

