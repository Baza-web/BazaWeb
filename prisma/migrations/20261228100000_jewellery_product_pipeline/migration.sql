CREATE TABLE "ProductDraft" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "brandId" TEXT NOT NULL,
  "listingRunId" TEXT NOT NULL,
  "sourceVisualRunId" TEXT NOT NULL,
  "shopifyProductGid" TEXT,
  "shopifyAdminUrl" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductDraft_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProductDraft_listingRunId_key" ON "ProductDraft"("listingRunId");
CREATE INDEX "ProductDraft_businessId_brandId_createdAt_idx" ON "ProductDraft"("businessId","brandId","createdAt");
CREATE INDEX "ProductDraft_sourceVisualRunId_idx" ON "ProductDraft"("sourceVisualRunId");
ALTER TABLE "ProductDraft" ADD CONSTRAINT "ProductDraft_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductDraft" ADD CONSTRAINT "ProductDraft_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductDraft" ADD CONSTRAINT "ProductDraft_listingRunId_fkey" FOREIGN KEY ("listingRunId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductDraft" ADD CONSTRAINT "ProductDraft_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
