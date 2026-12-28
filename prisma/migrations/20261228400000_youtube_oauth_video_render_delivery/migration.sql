-- Phase 3L: YouTube OAuth account support and video render/upload lifecycle.
ALTER TYPE "ConnectedPlatform" ADD VALUE IF NOT EXISTS 'YOUTUBE';
ALTER TABLE "VideoRenderProject"
  ADD COLUMN "renderedAt" TIMESTAMP(3),
  ADD COLUMN "renderError" TEXT,
  ADD COLUMN "renderVariants" JSONB,
  ADD COLUMN "youtubeVideoId" TEXT,
  ADD COLUMN "youtubePrivacyStatus" TEXT;
CREATE INDEX "VideoRenderProject_youtubeVideoId_idx" ON "VideoRenderProject"("youtubeVideoId");
ALTER TABLE "VideoRenderProject" ADD COLUMN "youtubeShortsVideoId" TEXT;
CREATE INDEX "VideoRenderProject_youtubeShortsVideoId_idx" ON "VideoRenderProject"("youtubeShortsVideoId");
