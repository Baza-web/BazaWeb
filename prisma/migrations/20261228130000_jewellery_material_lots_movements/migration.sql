CREATE TYPE "JewelleryMaterialKind" AS ENUM ('METAL','GEMSTONE','FINDING','PACKAGING','OTHER');
CREATE TYPE "JewelleryMaterialMovementType" AS ENUM ('RECEIPT','CONSUMPTION','RETURN','ADJUSTMENT_IN','ADJUSTMENT_OUT');
CREATE TABLE "JewelleryMaterialLot" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"branchId" TEXT NOT NULL,"supplierId" TEXT NOT NULL,
"purchaseOrderId" TEXT,"purchaseOrderItemId" TEXT,"lotNumber" TEXT NOT NULL,"materialName" TEXT NOT NULL,
"kind" "JewelleryMaterialKind" NOT NULL,"metalType" TEXT,"purity" TEXT,"gemstoneType" TEXT,
"unit" TEXT NOT NULL,"receivedQty" DOUBLE PRECISION NOT NULL,"remainingQty" DOUBLE PRECISION NOT NULL,
"unitCost" DOUBLE PRECISION NOT NULL,"currency" TEXT NOT NULL DEFAULT 'LKR',"receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"sourceNote" TEXT NOT NULL,"createdById" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "JewelleryMaterialLot_pkey" PRIMARY KEY ("id"));
CREATE TABLE "JewelleryMaterialMovement" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"lotId" TEXT NOT NULL,"manufacturingJobId" TEXT,
"type" "JewelleryMaterialMovementType" NOT NULL,"quantity" DOUBLE PRECISION NOT NULL,
"unitCostSnapshot" DOUBLE PRECISION NOT NULL,"reference" TEXT,"notes" TEXT,"performedById" TEXT NOT NULL,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "JewelleryMaterialMovement_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "JewelleryMaterialLot_businessId_lotNumber_key" ON "JewelleryMaterialLot"("businessId","lotNumber");
CREATE INDEX "JewelleryMaterialLot_businessId_kind_receivedAt_idx" ON "JewelleryMaterialLot"("businessId","kind","receivedAt");
CREATE INDEX "JewelleryMaterialLot_supplierId_idx" ON "JewelleryMaterialLot"("supplierId");
CREATE INDEX "JewelleryMaterialLot_branchId_idx" ON "JewelleryMaterialLot"("branchId");
CREATE INDEX "JewelleryMaterialMovement_businessId_createdAt_idx" ON "JewelleryMaterialMovement"("businessId","createdAt");
CREATE INDEX "JewelleryMaterialMovement_lotId_createdAt_idx" ON "JewelleryMaterialMovement"("lotId","createdAt");
CREATE INDEX "JewelleryMaterialMovement_manufacturingJobId_idx" ON "JewelleryMaterialMovement"("manufacturingJobId");
ALTER TABLE "JewelleryMaterialLot" ADD CONSTRAINT "JewelleryMaterialLot_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryMaterialLot" ADD CONSTRAINT "JewelleryMaterialLot_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryMaterialLot" ADD CONSTRAINT "JewelleryMaterialLot_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryMaterialMovement" ADD CONSTRAINT "JewelleryMaterialMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryMaterialMovement" ADD CONSTRAINT "JewelleryMaterialMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "JewelleryMaterialLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryMaterialMovement" ADD CONSTRAINT "JewelleryMaterialMovement_manufacturingJobId_fkey" FOREIGN KEY ("manufacturingJobId") REFERENCES "ManufacturingJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "JewelleryMaterialMovement" ADD CONSTRAINT "JewelleryMaterialMovement_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;