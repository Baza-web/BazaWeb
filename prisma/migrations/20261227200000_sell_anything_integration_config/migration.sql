CREATE TABLE "SellAnythingIntegrationConfig" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "branchId" TEXT,
  "systemStaffId" TEXT,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "allowSettlements" BOOLEAN NOT NULL DEFAULT false,
  "allowRefunds" BOOLEAN NOT NULL DEFAULT false,
  "allowCommissions" BOOLEAN NOT NULL DEFAULT false,
  "allowCreditSales" BOOLEAN NOT NULL DEFAULT false,
  "accountMappings" JSONB NOT NULL,
  "updatedByEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SellAnythingIntegrationConfig_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SellAnythingIntegrationConfig_businessId_key" ON "SellAnythingIntegrationConfig"("businessId");
CREATE INDEX "SellAnythingIntegrationConfig_enabled_idx" ON "SellAnythingIntegrationConfig"("enabled");
ALTER TABLE "SellAnythingIntegrationConfig"
  ADD CONSTRAINT "SellAnythingIntegrationConfig_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
