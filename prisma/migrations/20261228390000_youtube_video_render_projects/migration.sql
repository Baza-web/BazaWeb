-- Phase 3K: add YouTube to content and connected-platform enums.
ALTER TYPE "SocialPlatform" ADD VALUE IF NOT EXISTS 'YOUTUBE';
ALTER TYPE "ConnectedPlatform" ADD VALUE IF NOT EXISTS 'YOUTUBE';
