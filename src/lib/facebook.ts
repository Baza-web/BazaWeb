import "server-only";

const GRAPH_API_VERSION = "v21.0";

export function facebookConfigured() {
  return Boolean(process.env.FACEBOOK_PAGE_ACCESS_TOKEN && process.env.FACEBOOK_PAGE_ID);
}

/**
 * Publishes a single image post to a Facebook Page via the Graph API's
 * /{page-id}/photos endpoint (one call — unlike Instagram's two-step
 * container/publish flow, a Page photo post is published directly).
 * https://developers.facebook.com/docs/graph-api/reference/page/photos/
 */
export async function publishToFacebook(params: { imageUrl: string; caption: string }): Promise<{ postId: string }> {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const pageId = process.env.FACEBOOK_PAGE_ID;
  if (!token || !pageId) {
    throw new Error("Facebook isn't configured — set FACEBOOK_PAGE_ACCESS_TOKEN and FACEBOOK_PAGE_ID.");
  }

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
