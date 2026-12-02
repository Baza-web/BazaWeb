import "server-only";
import { getBrandAccount } from "./brandSocialAccounts";

const GRAPH_API_VERSION = "v21.0";

/** Same fallback reasoning as resolveInstagramAccount in instagram.ts. */
export async function resolveFacebookAccount(brandId: string): Promise<{ accessToken: string; pageId: string } | null> {
  const brandAccount = await getBrandAccount(brandId, "FACEBOOK");
  if (brandAccount) return { accessToken: brandAccount.accessToken, pageId: brandAccount.externalAccountId };

  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FACEBOOK_PAGE_ID;
  if (token && pageId) return { accessToken: token, pageId };
  return null;
}

export async function facebookConfigured(brandId: string) {
  return (await resolveFacebookAccount(brandId)) !== null;
}

/**
 * Publishes a single image post to a Facebook Page via the Graph API's
 * /{page-id}/photos endpoint (one call — unlike Instagram's two-step
 * container/publish flow, a Page photo post is published directly).
 * https://developers.facebook.com/docs/graph-api/reference/page/photos/
 */
export async function publishToFacebook(params: {
  accessToken: string;
  pageId: string;
  imageUrl: string;
  caption: string;
}): Promise<{ postId: string }> {
  const { accessToken: token, pageId } = params;

  const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${pageId}/photos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: params.imageUrl, caption: params.caption, access_token: token }),
  });
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data?.error?.message || "Failed to publish to Facebook.");
  }

  // A page photo post's own post id is `post_id` (the id field is the photo/attachment id).
  return { postId: data.post_id || data.id };
}
