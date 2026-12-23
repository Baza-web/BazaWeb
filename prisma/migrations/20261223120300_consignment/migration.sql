-- AlterEnum
ALTER TYPE "MemoStatus" ADD VALUE 'CLOSED';

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "brokerMemoItemId" TEXT,
ADD COLUMN     "consignedCostEach" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "BrokerMemo" ADD COLUMN     "customerId" TEXT,
ALTER COLUMN "brokerId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "BrokerMemoItem" ADD COLUMN     "soldQuantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "BrokerMemoEditRequest" ADD COLUMN     "saleAmountPaid" DOUBLE PRECISION,
ADD COLUMN     "salePaymentMethod" "PaymentMethod";

-- CreateTable
CREATE TABLE "ConsignmentIn" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "agreedPrice" DOUBLE PRECISION,
    "returnBy" TIMESTAMP(3),
    "note" TEXT,
    "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastPaidAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "returnedQuantity" INTEGER,
    "returnNote" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsignmentIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConsignmentIn_itemId_key" ON "ConsignmentIn"("itemId");

-- CreateIndex
CREATE INDEX "ConsignmentIn_businessId_returnedAt_idx" ON "ConsignmentIn"("businessId", "returnedAt");

-- CreateIndex
CREATE INDEX "ConsignmentIn_supplierId_idx" ON "ConsignmentIn"("supplierId");

-- CreateIndex
CREATE INDEX "BrokerMemo_customerId_idx" ON "BrokerMemo"("customerId");

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_brokerMemoItemId_fkey" FOREIGN KEY ("brokerMemoItemId") REFERENCES "BrokerMemoItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerMemo" ADD CONSTRAINT "BrokerMemo_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsignmentIn" ADD CONSTRAINT "ConsignmentIn_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsignmentIn" ADD CONSTRAINT "ConsignmentIn_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsignmentIn" ADD CONSTRAINT "ConsignmentIn_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsignmentIn" ADD CONSTRAINT "ConsignmentIn_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

