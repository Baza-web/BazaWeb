-- Phase 3J: visual assets, image variants and video storyboards
CREATE TABLE "ContentVisualAsset" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"jobId" TEXT NOT NULL,"assetType" TEXT NOT NULL,"platform" "SocialPlatform" NOT NULL,
"aspectRatio" TEXT NOT NULL,"prompt" TEXT NOT NULL,"assetUrl" TEXT,"mimeType" TEXT,"status" TEXT NOT NULL DEFAULT 'DRAFT',
"createdById" TEXT NOT NULL,"approvedById" TEXT,"approvedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "ContentVisualAsset_pkey" PRIMARY KEY ("id"));
CREATE INDEX "ContentVisualAsset_businessId_createdAt_idx" ON "ContentVisualAsset"("businessId","createdAt");
CREATE INDEX "ContentVisualAsset_jobId_assetType_idx" ON "ContentVisualAsset"("jobId","assetType");
ALTER TABLE "ContentVisualAsset" ADD CONSTRAINT "ContentVisualAsset_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ContentVisualAsset" ADD CONSTRAINT "ContentVisualAsset_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ContentProductionJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
