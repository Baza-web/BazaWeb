CREATE TYPE "WorkshopActualKind" AS ENUM ('METAL_USED','GEMSTONE_USED','LABOUR','WASTAGE','SCRAP_RECOVERY','OTHER_COST');
CREATE TABLE "WorkshopActualEntry" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "manufacturingJobId" TEXT NOT NULL,
 "recordedById" TEXT NOT NULL,
 "kind" "WorkshopActualKind" NOT NULL,
 "quantity" DOUBLE PRECISION NOT NULL,
 "unit" TEXT NOT NULL,
 "unitRate" DOUBLE PRECISION,
 "amount" DOUBLE PRECISION,
 "currency" TEXT NOT NULL DEFAULT 'LKR',
 "description" TEXT NOT NULL,
 "reference" TEXT,
 "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "WorkshopActualEntry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WorkshopActualEntry_businessId_occurredAt_idx" ON "WorkshopActualEntry"("businessId","occurredAt");
CREATE INDEX "WorkshopActualEntry_manufacturingJobId_occurredAt_idx" ON "WorkshopActualEntry"("manufacturingJobId","occurredAt");
CREATE INDEX "WorkshopActualEntry_recordedById_idx" ON "WorkshopActualEntry"("recordedById");
ALTER TABLE "WorkshopActualEntry" ADD CONSTRAINT "WorkshopActualEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkshopActualEntry" ADD CONSTRAINT "WorkshopActualEntry_manufacturingJobId_fkey" FOREIGN KEY ("manufacturingJobId") REFERENCES "ManufacturingJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WorkshopActualEntry" ADD CONSTRAINT "WorkshopActualEntry_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
