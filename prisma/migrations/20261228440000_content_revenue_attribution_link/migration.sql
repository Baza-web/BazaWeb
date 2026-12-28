-- Phase 3P: link reconciled revenue attribution credits to a source content post.
ALTER TABLE "MarketingAttributionCredit" ADD COLUMN "socialPostId" TEXT;
CREATE INDEX "MarketingAttributionCredit_businessId_socialPostId_idx" ON "MarketingAttributionCredit"("businessId","socialPostId");
ALTER TABLE "MarketingAttributionCredit" ADD CONSTRAINT "MarketingAttributionCredit_socialPostId_fkey" FOREIGN KEY ("socialPostId") REFERENCES "SocialPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;
