-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "sellerAddress" TEXT,
ADD COLUMN     "sellerCountry" TEXT,
ADD COLUMN     "sellerDetailsAt" TIMESTAMP(3),
ADD COLUMN     "sellerKind" TEXT,
ADD COLUMN     "sellerLegalName" TEXT,
ADD COLUMN     "sellerRegNumber" TEXT;

-- AlterTable
ALTER TABLE "GemLabCertificateLink" ADD COLUMN     "publicCheck" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "StoneReport" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "labName" TEXT NOT NULL,
    "reportNumber" TEXT NOT NULL,
    "showCopy" BOOLEAN NOT NULL DEFAULT false,
    "checkedAt" TIMESTAMP(3),
    "checkedByEmail" TEXT,
    "checkedCarats" DOUBLE PRECISION,
    "refusedNote" TEXT,
    "createdByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoneReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoneReportCopy" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoneReportCopy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoneReport_businessId_idx" ON "StoneReport"("businessId");

-- CreateIndex
CREATE INDEX "StoneReport_checkedAt_idx" ON "StoneReport"("checkedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoneReport_inventoryItemId_reportNumber_key" ON "StoneReport"("inventoryItemId", "reportNumber");

-- CreateIndex
CREATE UNIQUE INDEX "StoneReportCopy_reportId_key" ON "StoneReportCopy"("reportId");

-- CreateIndex
CREATE INDEX "GemLabCertificateLink_certificateNumber_idx" ON "GemLabCertificateLink"("certificateNumber");

-- CreateIndex
CREATE INDEX "GemLabCertificateLink_publicCheck_lastSyncedAt_idx" ON "GemLabCertificateLink"("publicCheck", "lastSyncedAt");

-- AddForeignKey
ALTER TABLE "StoneReport" ADD CONSTRAINT "StoneReport_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoneReport" ADD CONSTRAINT "StoneReport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoneReport" ADD CONSTRAINT "StoneReport_createdByStaffId_fkey" FOREIGN KEY ("createdByStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoneReportCopy" ADD CONSTRAINT "StoneReportCopy_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "StoneReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoneReportCopy" ADD CONSTRAINT "StoneReportCopy_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

