-- Phase 3I: brand-safe content production packages and platform variants
CREATE TABLE "ContentProductionJob" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"briefId" TEXT,"brandId" TEXT,"sourceTitle" TEXT NOT NULL,"objective" TEXT NOT NULL,
"verifiedFacts" JSONB NOT NULL,"guardrails" JSONB NOT NULL,"variants" JSONB NOT NULL,"status" TEXT NOT NULL DEFAULT 'DRAFT',
"createdById" TEXT NOT NULL,"approvedById" TEXT,"approvedAt" TIMESTAMP(3),"convertedPostIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "ContentProductionJob_pkey" PRIMARY KEY ("id"));
CREATE INDEX "ContentProductionJob_businessId_status_createdAt_idx" ON "ContentProductionJob"("businessId","status","createdAt");
CREATE INDEX "ContentProductionJob_brandId_createdAt_idx" ON "ContentProductionJob"("brandId","createdAt");
ALTER TABLE "ContentProductionJob" ADD CONSTRAINT "ContentProductionJob_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContentProductionJob" ADD CONSTRAINT "ContentProductionJob_briefId_fkey" FOREIGN KEY ("briefId") REFERENCES "MarketingContentBrief"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ContentProductionJob" ADD CONSTRAINT "ContentProductionJob_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
