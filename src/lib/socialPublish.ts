import { instagramConfigured } from "@/lib/instagram";
import { facebookConfigured } from "@/lib/facebook";
import { pinterestConfigured } from "@/lib/pinterest";

/** Platforms the scheduled publish cron actually knows how to post to. */
export const AUTO_PUBLISHABLE_PLATFORMS = ["INSTAGRAM", "FACEBOOK", "PINTEREST"] as const;

export const AUTO_PUBLISHABLE_PLATFORM_LABELS: Record<(typeof AUTO_PUBLISHABLE_PLATFORMS)[number], string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  PINTEREST: "Pinterest",
};

/** Whether THIS brand has a working connection for this platform — configuration is per-brand, not deployment-wide. */
export async function autoPublishConfigured(brandId: string, platform: string) {
  if (platform === "INSTAGRAM") return instagramConfigured(brandId);
  if (platform === "FACEBOOK") return facebookConfigured(brandId);
  if (platform === "PINTEREST") return pinterestConfigured(brandId);
  return false;
}
