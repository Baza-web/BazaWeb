CREATE TYPE "JewelleryCostingStatus" AS ENUM ('DRAFT', 'APPROVED', 'SUPERSEDED');
CREATE TABLE "JewelleryCosting" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"manufacturingJobId" TEXT NOT NULL,"version" INTEGER NOT NULL,
"status" "JewelleryCostingStatus" NOT NULL DEFAULT 'DRAFT',"currency" TEXT NOT NULL DEFAULT 'LKR',
"metalType" TEXT NOT NULL,"metalPurity" TEXT NOT NULL,"metalWeightG" DOUBLE PRECISION NOT NULL,"metalRatePerG" DOUBLE PRECISION NOT NULL,
"gemstoneCost" DOUBLE PRECISION NOT NULL DEFAULT 0,"gemstoneDescription" TEXT,"labourHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
"labourRatePerHour" DOUBLE PRECISION NOT NULL DEFAULT 0,"overheadCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
"wastagePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,"otherCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
"unitCost" DOUBLE PRECISION NOT NULL,"quantity" INTEGER NOT NULL DEFAULT 1,"totalCost" DOUBLE PRECISION NOT NULL,
"targetMarginPercent" DOUBLE PRECISION NOT NULL,"recommendedUnitPrice" DOUBLE PRECISION NOT NULL,
"sourceNote" TEXT NOT NULL,"rateEffectiveAt" TIMESTAMP(3) NOT NULL,"createdById" TEXT NOT NULL,
"approvedById" TEXT,"approvedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "JewelleryCosting_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "JewelleryCosting_manufacturingJobId_version_key" ON "JewelleryCosting"("manufacturingJobId","version");
CREATE INDEX "JewelleryCosting_businessId_status_createdAt_idx" ON "JewelleryCosting"("businessId","status","createdAt");
ALTER TABLE "JewelleryCosting" ADD CONSTRAINT "JewelleryCosting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JewelleryCosting" ADD CONSTRAINT "JewelleryCosting_manufacturingJobId_fkey" FOREIGN KEY ("manufacturingJobId") REFERENCES "ManufacturingJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;