-- Phase 3M: YouTube channel growth analytics and governed optimisation recommendations.
CREATE TABLE "YouTubeAnalyticsSnapshot" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "brandId" TEXT NOT NULL,
  "videoId" TEXT NOT NULL,
  "day" TIMESTAMP(3) NOT NULL,
  "metrics" JSONB NOT NULL,
  "retention" JSONB,
  "impressions" JSONB,
  "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "YouTubeAnalyticsSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YouTubeAnalyticsSnapshot_brandId_videoId_day_key" ON "YouTubeAnalyticsSnapshot"("brandId","videoId","day");
CREATE INDEX "YouTubeAnalyticsSnapshot_businessId_brandId_day_idx" ON "YouTubeAnalyticsSnapshot"("businessId","brandId","day");
ALTER TABLE "YouTubeAnalyticsSnapshot" ADD CONSTRAINT "YouTubeAnalyticsSnapshot_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeAnalyticsSnapshot" ADD CONSTRAINT "YouTubeAnalyticsSnapshot_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "YouTubeGrowthRecommendation" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "brandId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "rationale" TEXT NOT NULL,
  "suggestedAction" TEXT NOT NULL,
  "evidence" JSONB NOT NULL,
  "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "decidedAt" TIMESTAMP(3),
  "decidedById" TEXT,
  "decisionNote" TEXT,
  CONSTRAINT "YouTubeGrowthRecommendation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "YouTubeGrowthRecommendation_businessId_brandId_status_createdAt_idx" ON "YouTubeGrowthRecommendation"("businessId","brandId","status","createdAt");
ALTER TABLE "YouTubeGrowthRecommendation" ADD CONSTRAINT "YouTubeGrowthRecommendation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeGrowthRecommendation" ADD CONSTRAINT "YouTubeGrowthRecommendation_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
