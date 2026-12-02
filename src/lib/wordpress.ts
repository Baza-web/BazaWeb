import "server-only";
import { getBrandAccount } from "./brandSocialAccounts";

/**
 * WordPress-only — authenticates with an Application Password (built into
 * WordPress core since 5.6, under Users > Profile > Application Passwords;
 * never the account's real login password). The generic BrandSocialAccount
 * model only has one opaque "token" string, so username + application
 * password are packed together as JSON before encryption — see
 * packWordPressCredential/unpack below.
 */
export type WordPressCredential = { username: string; applicationPassword: string };

export function packWordPressCredential(cred: WordPressCredential): string {
  return JSON.stringify(cred);
}

function unpackWordPressCredential(packed: string): WordPressCredential {
  const parsed = JSON.parse(packed);
  if (!parsed.username || !parsed.applicationPassword) {
    throw new Error("Malformed WordPress credential.");
  }
  return parsed;
}

export async function resolveWordPressAccount(
  brandId: string,
): Promise<{ siteUrl: string; username: string; applicationPassword: string } | null> {
  const brandAccount = await getBrandAccount(brandId, "WORDPRESS");
  if (!brandAccount) return null;
  const { username, applicationPassword } = unpackWordPressCredential(brandAccount.accessToken);
  return { siteUrl: brandAccount.externalAccountId.replace(/\/$/, ""), username, applicationPassword };
}

export async function wordpressConfigured(brandId: string) {
  return (await resolveWordPressAccount(brandId)) !== null;
}

function authHeader(username: string, applicationPassword: string) {
  return "Basic " + Buffer.from(`${username}:${applicationPassword}`).toString("base64");
}

/**
 * Uploads an image to the site's media library, returning its attachment id
 * so it can be set as the post's featured_media. WordPress's media endpoint
 * takes raw bytes (not a URL), so we fetch the image ourselves first.
 * https://developer.wordpress.org/rest-api/reference/media/#create-a-media-item
 */
async function uploadFeaturedImage(params: {
  siteUrl: string;
  username: string;
  applicationPassword: string;
  imageUrl: string;
}): Promise<number> {
  const imageRes = await fetch(params.imageUrl);
  if (!imageRes.ok) throw new Error("Couldn't fetch the featured image to upload to WordPress.");
  const imageBytes = await imageRes.arrayBuffer();
  const contentType = imageRes.headers.get("content-type") || "image/jpeg";
  const filename = params.imageUrl.split("/").pop()?.split("?")[0] || "image.jpg";

  const res = await fetch(`${params.siteUrl}/wp-json/wp/v2/media`, {
    method: "POST",
    headers: {
      Authorization: authHeader(params.username, params.applicationPassword),
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
    body: imageBytes,
  });
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data?.message || "Failed to upload the featured image to WordPress.");
  }
  return data.id;
}

/**
 * Creates a published post on the connected WordPress site via its REST
 * API. https://developer.wordpress.org/rest-api/reference/posts/#create-a-post
 */
export async function publishToWordPress(params: {
  siteUrl: string;
  username: string;
  applicationPassword: string;
  title: string;
  bodyHtml: string;
  excerpt?: string;
  featuredImageUrl?: string;
}): Promise<{ postId: string }> {
  let featuredMediaId: number | undefined;
  if (params.featuredImageUrl) {
    featuredMediaId = await uploadFeaturedImage({
      siteUrl: params.siteUrl,
      username: params.username,
      applicationPassword: params.applicationPassword,
      imageUrl: params.featuredImageUrl,
    });
  }

  const res = await fetch(`${params.siteUrl}/wp-json/wp/v2/posts`, {
    method: "POST",
    headers: {
      Authorization: authHeader(params.username, params.applicationPassword),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: params.title,
      content: params.bodyHtml,
      excerpt: params.excerpt,
      status: "publish",
      ...(featuredMediaId ? { featured_media: featuredMediaId } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data?.message || "Failed to publish the post to WordPress.");
  }
  return { postId: String(data.id) };
}
