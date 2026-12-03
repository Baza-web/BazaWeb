import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toPublicUrl } from "@/lib/instagram";
import { resolveFacebookAccount, publishToFacebook, publishFacebookStory } from "@/lib/facebook";
import { recordBrandAccountError } from "@/lib/brandSocialAccounts";
import { notifyStaff } from "@/lib/notifications";

/**
 * Triggered every few minutes by a cron job on the server (see DEPLOY.md).
 * Publishes any Facebook post that a Creative scheduled, turned on
 * auto-publish for, and an Owner/Admin has approved — only once its
 * scheduled time has arrived. Nothing here is published without that
 * explicit approval step. Each post's own brand resolves its own connected
 * Page (see resolveFacebookAccount).
 */
export async function GET(request: Request) {
  const cronToken = process.env.CRON_TOKEN;
  if (!cronToken) {
    return NextResponse.json({ error: "CRON_TOKEN is not configured." }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("token") !== cronToken) {
    return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  }

  const duePosts = await db.socialPost.findMany({
    where: {
      platform: "FACEBOOK",
      autoPublish: true,
      approvedById: { not: null },
      publishedToFacebookAt: null,
      scheduledAt: { lte: new Date() },
    },
    include: { createdBy: true, approvedBy: true },
  });

  let published = 0;
  let failed = 0;
  let skipped = 0;

  for (const post of duePosts) {
    const account = await resolveFacebookAccount(post.brandId);
    if (!account) {
      skipped++;
      continue;
    }

    try {
      if (post.images.length === 0) {
        throw new Error("This post has no image to publish.");
      }
      const { postId } =
        post.contentType === "STORY"
          ? await publishFacebookStory({
              accessToken: account.accessToken,
              pageId: account.pageId,
              imageUrl: toPublicUrl(post.images[0]),
            })
          : await publishToFacebook({
              accessToken: account.accessToken,
              pageId: account.pageId,
              imageUrl: toPublicUrl(post.images[0]),
              caption: post.caption ?? "",
            });
      await db.socialPost.update({
        where: { id: post.id },
        data: { status: "POSTED", postedAt: new Date(), publishedToFacebookAt: new Date(), facebookPostId: postId, publishError: null },
      });
      published++;
      const surface = post.contentType === "STORY" ? "Facebook Story" : "Facebook";
      await notifyStaff(
        post.createdById,
        "SYSTEM",
        `Published to ${surface}`,
        `"${post.title}" was automatically posted to ${surface}.`,
        "/creative",
      );
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : "Unknown error publishing to Facebook.";
      await db.socialPost.update({ where: { id: post.id }, data: { publishError: message } });
      await recordBrandAccountError(post.brandId, "FACEBOOK", message);
      await notifyStaff(
        post.approvedById!,
        "SYSTEM",
        "Facebook publish failed",
        `"${post.title}" failed to publish: ${message}`,
        `/creative/posts/${post.id}`,
      );
    }
  }

  return NextResponse.json({ checked: duePosts.length, published, failed, skipped });
}
