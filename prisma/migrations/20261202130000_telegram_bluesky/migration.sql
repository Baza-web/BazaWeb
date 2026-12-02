-- AlterEnum
ALTER TYPE "SocialPlatform" ADD VALUE 'TELEGRAM';
ALTER TYPE "SocialPlatform" ADD VALUE 'BLUESKY';

-- AlterEnum
ALTER TYPE "ConnectedPlatform" ADD VALUE 'TELEGRAM';
ALTER TYPE "ConnectedPlatform" ADD VALUE 'BLUESKY';

-- AlterTable
ALTER TABLE "SocialPost" ADD COLUMN     "publishedToTelegramAt" TIMESTAMP(3),
ADD COLUMN     "telegramMessageId" TEXT,
ADD COLUMN     "publishedToBlueskyAt" TIMESTAMP(3),
ADD COLUMN     "blueskyPostUri" TEXT;
