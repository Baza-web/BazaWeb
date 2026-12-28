-- Phase 3O: platform-specific content distribution plans and variants.
CREATE TABLE "ContentDistributionPlan" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT NOT NULL,"sourcePostId" TEXT NOT NULL,
 "name" TEXT NOT NULL,"objective" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'DRAFT',"createdById" TEXT NOT NULL,
 "approvedById" TEXT,"approvedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "ContentDistributionPlan_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ContentDistributionPlan_businessId_brandId_status_createdAt_idx" ON "ContentDistributionPlan"("businessId","brandId","status","createdAt");
CREATE INDEX "ContentDistributionPlan_sourcePostId_idx" ON "ContentDistributionPlan"("sourcePostId");
ALTER TABLE "ContentDistributionPlan" ADD CONSTRAINT "ContentDistributionPlan_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDistributionPlan" ADD CONSTRAINT "ContentDistributionPlan_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ContentDistributionVariant" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT NOT NULL,"planId" TEXT NOT NULL,"platform" "SocialPlatform" NOT NULL,
 "title" TEXT NOT NULL,"caption" TEXT NOT NULL,"hashtags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],"callToAction" TEXT,
 "formatNotes" TEXT,"status" TEXT NOT NULL DEFAULT 'DRAFT',"socialPostId" TEXT,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "ContentDistributionVariant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ContentDistributionVariant_socialPostId_key" ON "ContentDistributionVariant"("socialPostId");
CREATE INDEX "ContentDistributionVariant_businessId_brandId_platform_status_idx" ON "ContentDistributionVariant"("businessId","brandId","platform","status");
CREATE INDEX "ContentDistributionVariant_planId_idx" ON "ContentDistributionVariant"("planId");
ALTER TABLE "ContentDistributionVariant" ADD CONSTRAINT "ContentDistributionVariant_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDistributionVariant" ADD CONSTRAINT "ContentDistributionVariant_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDistributionVariant" ADD CONSTRAINT "ContentDistributionVariant_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ContentDistributionPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentDistributionVariant" ADD CONSTRAINT "ContentDistributionVariant_socialPostId_fkey" FOREIGN KEY ("socialPostId") REFERENCES "SocialPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;
