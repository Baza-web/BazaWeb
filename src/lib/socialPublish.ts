import { instagramConfigured } from "@/lib/instagram";
import { facebookConfigured } from "@/lib/facebook";
import { pinterestConfigured } from "@/lib/pinterest";
import { telegramConfigured } from "@/lib/telegram";
import { blueskyConfigured } from "@/lib/bluesky";

/** Platforms the scheduled publish cron actually knows how to post to. */
export const AUTO_PUBLISHABLE_PLATFORMS = ["INSTAGRAM", "FACEBOOK", "PINTEREST", "TELEGRAM", "BLUESKY"] as const;

/** The only platforms with a "Story" content surface — every other platform ignores SocialPost.contentType entirely. */
export const STORY_CAPABLE_PLATFORMS = ["INSTAGRAM", "FACEBOOK"] as const;

export const AUTO_PUBLISHABLE_PLATFORM_LABELS: Record<(typeof AUTO_PUBLISHABLE_PLATFORMS)[number], string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  PINTEREST: "Pinterest",
  TELEGRAM: "Telegram",
  BLUESKY: "Bluesky",
};

/** Whether THIS brand has a working connection for this platform — configuration is per-brand, not deployment-wide. */
export async function autoPublishConfigured(brandId: string, platform: string) {
  if (platform === "INSTAGRAM") return instagramConfigured(brandId);
  if (platform === "FACEBOOK") return facebookConfigured(brandId);
  if (platform === "PINTEREST") return pinterestConfigured(brandId);
  if (platform === "TELEGRAM") return telegramConfigured(brandId);
  if (platform === "BLUESKY") return blueskyConfigured(brandId);
  return false;
}
