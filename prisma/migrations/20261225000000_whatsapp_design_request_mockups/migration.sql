-- AlterEnum
ALTER TYPE "WhatsAppOrderKind" ADD VALUE 'DESIGN_REQUEST';

-- AlterTable
ALTER TABLE "WhatsAppInboundOrder" ADD COLUMN     "mockupImagePath" TEXT,
ADD COLUMN     "mockupPrompt" TEXT,
ADD COLUMN     "mockupSentAt" TIMESTAMP(3),
ADD COLUMN     "mockupSentById" TEXT;

-- AddForeignKey
ALTER TABLE "WhatsAppInboundOrder" ADD CONSTRAINT "WhatsAppInboundOrder_mockupSentById_fkey" FOREIGN KEY ("mockupSentById") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

