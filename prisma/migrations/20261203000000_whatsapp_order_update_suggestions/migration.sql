-- CreateEnum
CREATE TYPE "WhatsAppOrderKind" AS ENUM ('NEW_ORDER', 'ORDER_UPDATE');

-- AlterTable
ALTER TABLE "WhatsAppInboundOrder"
  ADD COLUMN "kind" "WhatsAppOrderKind" NOT NULL DEFAULT 'NEW_ORDER',
  ADD COLUMN "proposedUpdate" JSONB,
  ADD COLUMN "senderStaffId" TEXT,
  ADD COLUMN "targetOrderId" TEXT;

-- CreateIndex
CREATE INDEX "WhatsAppInboundOrder_targetOrderId_idx" ON "WhatsAppInboundOrder"("targetOrderId");

-- AddForeignKey
ALTER TABLE "WhatsAppInboundOrder" ADD CONSTRAINT "WhatsAppInboundOrder_targetOrderId_fkey" FOREIGN KEY ("targetOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppInboundOrder" ADD CONSTRAINT "WhatsAppInboundOrder_senderStaffId_fkey" FOREIGN KEY ("senderStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
