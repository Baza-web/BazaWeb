-- CreateTable
CREATE TABLE "GemLabIntegration" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "businessId" TEXT NOT NULL,
    "encryptedApiKey" TEXT NOT NULL,
    "apiKeyPrefix" TEXT NOT NULL,
    "laboratorySlug" TEXT NOT NULL DEFAULT 'grl',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "connectedByStaffId" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GemLabIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GemLabIntegration_businessId_idx" ON "GemLabIntegration"("businessId");

-- AddForeignKey
ALTER TABLE "GemLabIntegration" ADD CONSTRAINT "GemLabIntegration_connectedByStaffId_fkey" FOREIGN KEY ("connectedByStaffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GemLabIntegration" ADD CONSTRAINT "GemLabIntegration_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

