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

/**
 * Publishes a Facebook Page Story — a two-step flow unlike a regular photo
 * post: first upload the photo unpublished (published=false, so it never
 * appears as a feed post on its own), then turn that photo into a Story via
 * /{page-id}/photo_stories. Stories have no caption field at all.
 * https://developers.facebook.com/docs/page-stories-api
 */
export async function publishFacebookStory(params: {
  accessToken: string;
  pageId: string;
  imageUrl: string;
}): Promise<{ postId: string }> {
  const { accessToken: token, pageId } = params;

  const photoRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${pageId}/photos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: params.imageUrl, published: false, access_token: token }),
  });
  const photoData = await photoRes.json();
  if (!photoRes.ok || !photoData.id) {
    throw new Error(photoData?.error?.message || "Failed to upload the photo for this Facebook Story.");
  }

  const storyRes = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${pageId}/photo_stories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photo_id: photoData.id, access_token: token }),
  });
  const storyData = await storyRes.json();
  if (!storyRes.ok || !storyData.post_id) {
    throw new Error(storyData?.error?.message || "Failed to publish this Facebook Story.");
  }

  return { postId: storyData.post_id };
}
