import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toPublicUrl } from "@/lib/instagram";
import { resolveBlueskyAccount, publishToBluesky } from "@/lib/bluesky";
import { recordBrandAccountError } from "@/lib/brandSocialAccounts";
import { notifyStaff } from "@/lib/notifications";

/**
 * Triggered every few minutes by a cron job on the server (see DEPLOY.md).
 * Publishes any Bluesky post that a Creative scheduled, turned on
 * auto-publish for, and an Owner/Admin has approved — only once its
 * scheduled time has arrived. Mirrors the other publish-* cron routes
 * exactly; see those for the shared reasoning.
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
      platform: "BLUESKY",
      autoPublish: true,
      approvedById: { not: null },
      publishedToBlueskyAt: null,
      scheduledAt: { lte: new Date() },
    },
    include: { createdBy: true, approvedBy: true },
  });

  let published = 0;
  let failed = 0;
  let skipped = 0;

  for (const post of duePosts) {
    const account = await resolveBlueskyAccount(post.brandId);
    if (!account) {
      skipped++;
      continue;
    }

    try {
      if (post.images.length === 0) {
        throw new Error("This post has no image to publish.");
      }
      const { postUri } = await publishToBluesky({
        handle: account.handle,
        appPassword: account.appPassword,
        imageUrl: toPublicUrl(post.images[0]),
        text: post.caption ?? "",
      });
      await db.socialPost.update({
        where: { id: post.id },
        data: { status: "POSTED", postedAt: new Date(), publishedToBlueskyAt: new Date(), blueskyPostUri: postUri, publishError: null },
      });
      published++;
      await notifyStaff(
        post.createdById,
        "SYSTEM",
        "Published to Bluesky",
        `"${post.title}" was automatically posted to Bluesky.`,
        "/creative",
      );
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : "Unknown error publishing to Bluesky.";
      await db.socialPost.update({ where: { id: post.id }, data: { publishError: message } });
      await recordBrandAccountError(post.brandId, "BLUESKY", message);
      await notifyStaff(
        post.approvedById!,
        "SYSTEM",
        "Bluesky publish failed",
        `"${post.title}" failed to publish: ${message}`,
        `/creative/posts/${post.id}`,
      );
    }
  }

  return NextResponse.json({ checked: duePosts.length, published, failed, skipped });
}
