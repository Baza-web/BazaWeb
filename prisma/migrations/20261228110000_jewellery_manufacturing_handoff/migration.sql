CREATE TYPE "ManufacturingJobStatus" AS ENUM ('SPECIFICATION_REVIEW','READY_FOR_WORKSHOP','IN_PROGRESS','QUALITY_CHECK','REVISION_REQUIRED','QC_PASSED','COMPLETED','ON_HOLD');
CREATE TABLE "ManufacturingJob" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "productDraftId" TEXT NOT NULL,
 "orderId" TEXT NOT NULL,
 "assignedStaffId" TEXT NOT NULL,
 "status" "ManufacturingJobStatus" NOT NULL DEFAULT 'SPECIFICATION_REVIEW',
 "specSnapshot" JSONB NOT NULL,
 "estimatedMaterials" JSONB NOT NULL,
 "actualMaterials" JSONB,
 "qcChecklist" JSONB NOT NULL,
 "qcNotes" TEXT,
 "approvedAt" TIMESTAMP(3),
 "completedAt" TIMESTAMP(3),
 "createdById" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "ManufacturingJob_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ManufacturingJob_productDraftId_key" ON "ManufacturingJob"("productDraftId");
CREATE UNIQUE INDEX "ManufacturingJob_orderId_key" ON "ManufacturingJob"("orderId");
CREATE INDEX "ManufacturingJob_businessId_status_createdAt_idx" ON "ManufacturingJob"("businessId","status","createdAt");
CREATE INDEX "ManufacturingJob_assignedStaffId_status_idx" ON "ManufacturingJob"("assignedStaffId","status");
ALTER TABLE "ManufacturingJob" ADD CONSTRAINT "ManufacturingJob_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ManufacturingJob" ADD CONSTRAINT "ManufacturingJob_productDraftId_fkey" FOREIGN KEY ("productDraftId") REFERENCES "ProductDraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ManufacturingJob" ADD CONSTRAINT "ManufacturingJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ManufacturingJob" ADD CONSTRAINT "ManufacturingJob_assignedStaffId_fkey" FOREIGN KEY ("assignedStaffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ManufacturingJob" ADD CONSTRAINT "ManufacturingJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
