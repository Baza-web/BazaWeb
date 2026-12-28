-- Phase 3N: controlled YouTube content experiments and verified ERP revenue attribution.
CREATE TABLE "YouTubeContentExperiment" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT NOT NULL,"name" TEXT NOT NULL,"hypothesis" TEXT NOT NULL,
 "experimentType" TEXT NOT NULL,"primaryMetric" TEXT NOT NULL DEFAULT 'VIEWS',"status" TEXT NOT NULL DEFAULT 'DRAFT',
 "minimumDays" INTEGER NOT NULL DEFAULT 7,"startedAt" TIMESTAMP(3),"endedAt" TIMESTAMP(3),"createdById" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "YouTubeContentExperiment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "YouTubeContentExperiment_businessId_brandId_status_createdAt_idx" ON "YouTubeContentExperiment"("businessId","brandId","status","createdAt");
ALTER TABLE "YouTubeContentExperiment" ADD CONSTRAINT "YouTubeContentExperiment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeContentExperiment" ADD CONSTRAINT "YouTubeContentExperiment_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "YouTubeContentExperimentVariant" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT NOT NULL,"experimentId" TEXT NOT NULL,"label" TEXT NOT NULL,
 "videoId" TEXT,"title" TEXT,"thumbnailUrl" TEXT,"destinationUrl" TEXT,"trackingCode" TEXT NOT NULL,"clickCount" INTEGER NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "YouTubeContentExperimentVariant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YouTubeContentExperimentVariant_trackingCode_key" ON "YouTubeContentExperimentVariant"("trackingCode");
CREATE INDEX "YouTubeContentExperimentVariant_businessId_brandId_experimentId_idx" ON "YouTubeContentExperimentVariant"("businessId","brandId","experimentId");
CREATE INDEX "YouTubeContentExperimentVariant_videoId_idx" ON "YouTubeContentExperimentVariant"("videoId");
ALTER TABLE "YouTubeContentExperimentVariant" ADD CONSTRAINT "YouTubeContentExperimentVariant_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeContentExperimentVariant" ADD CONSTRAINT "YouTubeContentExperimentVariant_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeContentExperimentVariant" ADD CONSTRAINT "YouTubeContentExperimentVariant_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "YouTubeContentExperiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "YouTubeContentExperimentAttribution" (
 "id" TEXT NOT NULL,"businessId" TEXT NOT NULL,"brandId" TEXT NOT NULL,"experimentId" TEXT NOT NULL,"variantId" TEXT NOT NULL,
 "saleId" TEXT,"orderId" TEXT,"revenueAmount" DOUBLE PRECISION NOT NULL,"currency" TEXT NOT NULL,"attributionBasis" TEXT NOT NULL,
 "evidenceNote" TEXT,"recordedById" TEXT NOT NULL,"attributedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "YouTubeContentExperimentAttribution_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YouTubeContentExperimentAttribution_saleId_key" ON "YouTubeContentExperimentAttribution"("saleId");
CREATE UNIQUE INDEX "YouTubeContentExperimentAttribution_orderId_key" ON "YouTubeContentExperimentAttribution"("orderId");
CREATE INDEX "YouTubeContentExperimentAttribution_businessId_brandId_attributedAt_idx" ON "YouTubeContentExperimentAttribution"("businessId","brandId","attributedAt");
CREATE INDEX "YouTubeContentExperimentAttribution_experimentId_variantId_idx" ON "YouTubeContentExperimentAttribution"("experimentId","variantId");
ALTER TABLE "YouTubeContentExperimentAttribution" ADD CONSTRAINT "YouTubeContentExperimentAttribution_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeContentExperimentAttribution" ADD CONSTRAINT "YouTubeContentExperimentAttribution_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeContentExperimentAttribution" ADD CONSTRAINT "YouTubeContentExperimentAttribution_experimentId_fkey" FOREIGN KEY ("experimentId") REFERENCES "YouTubeContentExperiment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YouTubeContentExperimentAttribution" ADD CONSTRAINT "YouTubeContentExperimentAttribution_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "YouTubeContentExperimentVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
