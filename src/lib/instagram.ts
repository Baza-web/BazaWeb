import "server-only";
import { getBrandAccount } from "./brandSocialAccounts";

const GRAPH_API_VERSION = "v21.0";

/**
 * Resolves which Instagram account a brand should publish through: its own
 * connected account (Channels page) first, falling back to the single
 * deployment-wide INSTAGRAM_ACCESS_TOKEN/INSTAGRAM_BUSINESS_ACCOUNT_ID env
 * vars if the brand hasn't connected its own yet. This keeps the original
 * single-account setup working untouched for anyone who configured it
 * before per-brand connections existed.
 */
export async function resolveInstagramAccount(brandId: string): Promise<{ accessToken: string; businessAccountId: string } | null> {
  const brandAccount = await getBrandAccount(brandId, "INSTAGRAM");
  if (brandAccount) return { accessToken: brandAccount.accessToken, businessAccountId: brandAccount.externalAccountId };

  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const igUserId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  if (token && igUserId) return { accessToken: token, businessAccountId: igUserId };
  return null;
}

export async function instagramConfigured(brandId: string) {
  return (await resolveInstagramAccount(brandId)) !== null;
}

/** Builds a full, public URL for an uploaded file, since Instagram's API must fetch the image itself. */
export function toPublicUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path; // already absolute (e.g. Vercel Blob)
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (!base) throw new Error("NEXT_PUBLIC_APP_URL isn't set — Instagram needs a public URL to fetch the image from.");
  return `${base.replace(/\/$/, "")}${path}`;
}

/**
 * Publishes a single image post (or, with `asStory`, an Instagram Story) via
 * the Graph API's two-step Content Publishing flow: create a media
 * container, then publish it. A Story container just adds `media_type:
 * STORIES` — the rest of the flow is identical. Stories don't render a
 * caption at all (the API silently ignores one), so it's omitted for those.
 * https://developers.facebook.com/docs/instagram-platform/content-publishing
 * https://developers.facebook.com/docs/instagram-platform/content-publishing#stories
 */
export async function publishToInstagram(params: {
  accessToken: string;
  businessAccountId: string;
  imageUrl: string;
  caption: string;
  asStory?: boolean;
}): Promise<{ mediaId: string }> {
  const { accessToken: token, businessAccountId: igUserId } = params;

  const containerRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${igUserId}/media`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      image_url: params.imageUrl,
      ...(params.asStory ? { media_type: "STORIES" } : { caption: params.caption }),
      access_token: token,
    }),
  });
  const containerData = await containerRes.json();
  if (!containerRes.ok || !containerData.id) {
    throw new Error(containerData?.error?.message || "Failed to create the Instagram media container.");
  }

  const publishRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${igUserId}/media_publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ creation_id: containerData.id, access_token: token }),
  });
  const publishData = await publishRes.json();
  if (!publishRes.ok || !publishData.id) {
    throw new Error(publishData?.error?.message || "Failed to publish to Instagram.");
  }

  return { mediaId: publishData.id };
}
