-- Phase 3H: content strategy, campaign-to-content intelligence and publishing optimisation
CREATE TABLE "MarketingContentPerformanceSnapshot" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"postId" TEXT NOT NULL,"platform" "SocialPlatform" NOT NULL,"source" TEXT NOT NULL DEFAULT 'MANUAL',
"observedAt" TIMESTAMP(3) NOT NULL,"impressions" INTEGER NOT NULL DEFAULT 0,"reach" INTEGER NOT NULL DEFAULT 0,"engagements" INTEGER NOT NULL DEFAULT 0,
"clicks" INTEGER NOT NULL DEFAULT 0,"conversions" INTEGER NOT NULL DEFAULT 0,"attributedRevenue" DOUBLE PRECISION NOT NULL DEFAULT 0,
"grossProfit" DOUBLE PRECISION,"currency" TEXT,"evidenceNote" TEXT,"recordedById" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "MarketingContentPerformanceSnapshot_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingContentRecommendation" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT,"platform" "SocialPlatform","title" TEXT NOT NULL,"rationale" TEXT NOT NULL,
"evidenceJson" JSONB NOT NULL,"suggestedAction" TEXT NOT NULL,"confidenceLabel" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'OPEN',
"createdById" TEXT NOT NULL,"decidedById" TEXT,"decidedAt" TIMESTAMP(3),"decisionNote" TEXT,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "MarketingContentRecommendation_pkey" PRIMARY KEY ("id"));
CREATE TABLE "MarketingContentBrief" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT,"platform" "SocialPlatform" NOT NULL,"title" TEXT NOT NULL,"objective" TEXT NOT NULL,
"audience" TEXT,"contentAngle" TEXT NOT NULL,"callToAction" TEXT,"evidenceJson" JSONB NOT NULL,"status" TEXT NOT NULL DEFAULT 'DRAFT',
"createdById" TEXT NOT NULL,"reviewedById" TEXT,"reviewedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "MarketingContentBrief_pkey" PRIMARY KEY ("id"));
CREATE INDEX "MarketingContentPerformanceSnapshot_businessId_platform_observedAt_idx" ON "MarketingContentPerformanceSnapshot"("businessId","platform","observedAt");
CREATE INDEX "MarketingContentPerformanceSnapshot_postId_observedAt_idx" ON "MarketingContentPerformanceSnapshot"("postId","observedAt");
CREATE INDEX "MarketingContentRecommendation_businessId_status_createdAt_idx" ON "MarketingContentRecommendation"("businessId","status","createdAt");
CREATE INDEX "MarketingContentBrief_businessId_status_createdAt_idx" ON "MarketingContentBrief"("businessId","status","createdAt");
ALTER TABLE "MarketingContentPerformanceSnapshot" ADD CONSTRAINT "MarketingContentPerformanceSnapshot_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingContentPerformanceSnapshot" ADD CONSTRAINT "MarketingContentPerformanceSnapshot_postId_fkey" FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingContentRecommendation" ADD CONSTRAINT "MarketingContentRecommendation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MarketingContentBrief" ADD CONSTRAINT "MarketingContentBrief_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
