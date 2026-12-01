import { instagramConfigured } from "@/lib/instagram";
import { facebookConfigured } from "@/lib/facebook";

/** Platforms the scheduled publish cron actually knows how to post to. */
export const AUTO_PUBLISHABLE_PLATFORMS = ["INSTAGRAM", "FACEBOOK"] as const;

export function autoPublishConfigured(platform: string) {
  if (platform === "INSTAGRAM") return instagramConfigured();
  if (platform === "FACEBOOK") return facebookConfigured();
  return false;
}
