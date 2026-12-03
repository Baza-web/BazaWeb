-- Add SocialContentType (POST/STORY) so a Creative Hub post can be published
-- as an Instagram/Facebook Story instead of a regular feed post. Ignored by
-- every other platform's publish cron, which has no "story" concept.
CREATE TYPE "SocialContentType" AS ENUM ('POST', 'STORY');

ALTER TABLE "SocialPost" ADD COLUMN "contentType" "SocialContentType" NOT NULL DEFAULT 'POST';
