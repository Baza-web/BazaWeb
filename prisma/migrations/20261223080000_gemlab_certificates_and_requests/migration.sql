-- CreateEnum
CREATE TYPE "GemLabCertificateStatus" AS ENUM ('ISSUED', 'AMENDED', 'SUPERSEDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "GemLabSubmissionStatus" AS ENUM ('REQUESTED', 'RECEIVED', 'CERTIFIED', 'REJECTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'CERTIFICATION_UPDATE';

-- AlterTable
ALTER TABLE "GemLabIntegration" ADD COLUMN     "accessCheckedAt" TIMESTAMP(3),
ADD COLUMN     "attentionReason" TEXT,
ADD COLUMN     "attentionSince" TIMESTAMP(3),
ADD COLUMN     "credentialName" TEXT,
ADD COLUMN     "laboratoryId" TEXT,
ADD COLUMN     "laboratoryName" TEXT,
ADD COLUMN     "lastRefreshAt" TIMESTAMP(3),
ADD COLUMN     "lastRefreshError" TEXT,
ADD COLUMN     "lastRefreshErrorAt" TIMESTAMP(3),
ADD COLUMN     "needsAttention" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requestsSyncedThrough" TIMESTAMP(3),
ADD COLUMN     "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "GemLabCertificateLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "certificateNumber" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" "GemLabCertificateStatus" NOT NULL,
    "issuedAt" TIMESTAMP(3),
    "statusChangedAt" TIMESTAMP(3),
    "supersededByCertificateNumber" TEXT,
    "verificationUrl" TEXT,
    "laboratoryName" TEXT NOT NULL,
    "subject" JSONB NOT NULL,
    "submissionId" TEXT,
    "linkedByStaffId" TEXT,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL,
    "missingAtLabSince" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GemLabCertificateLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GemLabSubmission" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "gemlabSubmissionId" TEXT NOT NULL,
    "externalReference" TEXT NOT NULL,
    "status" "GemLabSubmissionStatus" NOT NULL,
    "itemKind" TEXT NOT NULL,
    "requestedCertificateType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "notes" TEXT,
    "sampleNumber" TEXT,
    "certificateNumbers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rejectionReason" TEXT,
    "certificatesLinkedAt" TIMESTAMP(3),
    "requestedByStaffId" TEXT NOT NULL,
    "remoteUpdatedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GemLabSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GemLabCertificateLink_inventoryItemId_idx" ON "GemLabCertificateLink"("inventoryItemId");

-- CreateIndex
CREATE INDEX "GemLabCertificateLink_businessId_status_idx" ON "GemLabCertificateLink"("businessId", "status");

-- CreateIndex
CREATE INDEX "GemLabCertificateLink_businessId_lastSyncedAt_idx" ON "GemLabCertificateLink"("businessId", "lastSyncedAt");

-- CreateIndex
CREATE UNIQUE INDEX "GemLabCertificateLink_businessId_certificateNumber_key" ON "GemLabCertificateLink"("businessId", "certificateNumber");

-- CreateIndex
CREATE INDEX "GemLabSubmission_inventoryItemId_idx" ON "GemLabSubmission"("inventoryItemId");

-- CreateIndex
CREATE INDEX "GemLabSubmission_businessId_status_idx" ON "GemLabSubmission"("businessId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GemLabSubmission_businessId_gemlabSubmissionId_key" ON "GemLabSubmission"("businessId", "gemlabSubmissionId");

-- AddForeignKey
ALTER TABLE "GemLabCertificateLink" ADD CONSTRAINT "GemLabCertificateLink_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabCertificateLink" ADD CONSTRAINT "GemLabCertificateLink_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "GemLabSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabCertificateLink" ADD CONSTRAINT "GemLabCertificateLink_linkedByStaffId_fkey" FOREIGN KEY ("linkedByStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabCertificateLink" ADD CONSTRAINT "GemLabCertificateLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabSubmission" ADD CONSTRAINT "GemLabSubmission_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabSubmission" ADD CONSTRAINT "GemLabSubmission_requestedByStaffId_fkey" FOREIGN KEY ("requestedByStaffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabSubmission" ADD CONSTRAINT "GemLabSubmission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

