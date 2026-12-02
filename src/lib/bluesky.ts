import "server-only";
import { getBrandAccount } from "./brandSocialAccounts";

const PDS = "https://bsky.social";

/**
 * Bluesky-only — no deployment-wide env var fallback. externalAccountId
 * stores the handle (e.g. "bazaboutique.bsky.social"); accessToken stores
 * an *app password* (created under Bluesky Settings > App Passwords, never
 * the account's real login password) — a long-lived credential we re-use
 * to log in fresh each time, rather than storing and refreshing a session
 * JWT (those expire in ~2 hours; the app password itself doesn't).
 */
export async function resolveBlueskyAccount(brandId: string): Promise<{ handle: string; appPassword: string } | null> {
  const brandAccount = await getBrandAccount(brandId, "BLUESKY");
  if (!brandAccount) return null;
  return { handle: brandAccount.externalAccountId, appPassword: brandAccount.accessToken };
}

export async function blueskyConfigured(brandId: string) {
  return (await resolveBlueskyAccount(brandId)) !== null;
}

/**
 * Posts a single image + text to Bluesky via the AT Protocol: log in with
 * the app password to get a fresh session, upload the image as a blob,
 * then create the post record embedding it.
 * https://docs.bsky.app/docs/tutorials/creating-a-post
 */
export async function publishToBluesky(params: {
  handle: string;
  appPassword: string;
  imageUrl: string;
  text: string;
}): Promise<{ postUri: string }> {
  const sessionRes = await fetch(`${PDS}/xrpc/com.atproto.server.createSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: params.handle, password: params.appPassword }),
  });
  const session = await sessionRes.json();
  if (!sessionRes.ok || !session.accessJwt) {
    throw new Error(session?.message || "Failed to log in to Bluesky — check the handle and app password.");
  }

  const imageRes = await fetch(params.imageUrl);
  if (!imageRes.ok) throw new Error("Couldn't fetch the post image to upload to Bluesky.");
  const imageBytes = await imageRes.arrayBuffer();
  const contentType = imageRes.headers.get("content-type") || "image/jpeg";

  const blobRes = await fetch(`${PDS}/xrpc/com.atproto.repo.uploadBlob`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.accessJwt}`, "Content-Type": contentType },
    body: imageBytes,
  });
  const blobData = await blobRes.json();
  if (!blobRes.ok || !blobData.blob) {
    throw new Error(blobData?.message || "Failed to upload the image to Bluesky.");
  }

  const recordRes = await fetch(`${PDS}/xrpc/com.atproto.repo.createRecord`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.accessJwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      repo: session.did,
      collection: "app.bsky.feed.post",
      record: {
        $type: "app.bsky.feed.post",
        text: params.text,
        createdAt: new Date().toISOString(),
        embed: { $type: "app.bsky.embed.images", images: [{ image: blobData.blob, alt: "" }] },
      },
    }),
  });
  const recordData = await recordRes.json();
  if (!recordRes.ok || !recordData.uri) {
    throw new Error(recordData?.message || "Failed to publish the post to Bluesky.");
  }

  return { postUri: recordData.uri };
}
