-- Phase 3K: YouTube content support and render-ready video projects
ALTER TYPE "SocialPlatform" ADD VALUE IF NOT EXISTS 'YOUTUBE';
ALTER TYPE "ConnectedPlatform" ADD VALUE IF NOT EXISTS 'YOUTUBE';
CREATE TABLE "VideoRenderProject" (
"id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"jobId" TEXT NOT NULL,"title" TEXT NOT NULL,
"sourcePlatform" "SocialPlatform" NOT NULL,"editPlan" JSONB NOT NULL,"exportProfiles" JSONB NOT NULL,
"status" TEXT NOT NULL DEFAULT 'DRAFT',"createdById" TEXT NOT NULL,"approvedById" TEXT,"approvedAt" TIMESTAMP(3),
"renderedAssetUrl" TEXT,"renderedMimeType" TEXT,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "VideoRenderProject_pkey" PRIMARY KEY ("id"));
CREATE INDEX "VideoRenderProject_businessId_status_createdAt_idx" ON "VideoRenderProject"("businessId","status","createdAt");
CREATE INDEX "VideoRenderProject_jobId_createdAt_idx" ON "VideoRenderProject"("jobId","createdAt");
ALTER TABLE "VideoRenderProject" ADD CONSTRAINT "VideoRenderProject_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VideoRenderProject" ADD CONSTRAINT "VideoRenderProject_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ContentProductionJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
