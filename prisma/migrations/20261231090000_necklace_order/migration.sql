-- AlterTable
ALTER TABLE "NecklaceName" ADD COLUMN     "orderId" TEXT;

-- CreateIndex
CREATE INDEX "NecklaceName_orderId_idx" ON "NecklaceName"("orderId");

-- AddForeignKey
ALTER TABLE "NecklaceName" ADD CONSTRAINT "NecklaceName_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

