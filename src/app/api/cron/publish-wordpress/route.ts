import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toPublicUrl } from "@/lib/instagram";
import { resolveWordPressAccount, publishToWordPress } from "@/lib/wordpress";
import { recordBrandAccountError } from "@/lib/brandSocialAccounts";
import { notifyStaff } from "@/lib/notifications";

/**
 * Triggered every few minutes by a cron job on the server (see DEPLOY.md).
 * Publishes any Blog post a Creative scheduled, that an Owner/Admin has
 * approved, once its scheduled time has arrived — same gate as the social
 * publish-* crons, just for the brand's connected WordPress site.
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

  const duePosts = await db.blogPost.findMany({
    where: {
      status: "SCHEDULED",
      approvedById: { not: null },
      wordpressPostId: null,
      scheduledAt: { lte: new Date() },
    },
  });

  let published = 0;
  let failed = 0;
  let skipped = 0;

  for (const post of duePosts) {
    const account = await resolveWordPressAccount(post.brandId);
    if (!account) {
      skipped++;
      continue;
    }

    try {
      const { postId } = await publishToWordPress({
        siteUrl: account.siteUrl,
        username: account.username,
        applicationPassword: account.applicationPassword,
        title: post.title,
        bodyHtml: post.bodyHtml,
        excerpt: post.excerpt ?? undefined,
        featuredImageUrl: post.featuredImage ? toPublicUrl(post.featuredImage) : undefined,
      });
      await db.blogPost.update({
        where: { id: post.id },
        data: { status: "PUBLISHED", publishedAt: new Date(), wordpressPostId: postId, publishError: null },
      });
      published++;
      await notifyStaff(
        post.createdById,
        "SYSTEM",
        "Published to WordPress",
        `"${post.title}" was automatically published to WordPress.`,
        "/creative/blog",
      );
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : "Unknown error publishing to WordPress.";
      await db.blogPost.update({ where: { id: post.id }, data: { publishError: message } });
      await recordBrandAccountError(post.brandId, "WORDPRESS", message);
      await notifyStaff(
        post.approvedById!,
        "SYSTEM",
        "WordPress publish failed",
        `"${post.title}" failed to publish: ${message}`,
        `/creative/blog/${post.id}`,
      );
    }
  }

  return NextResponse.json({ checked: duePosts.length, published, failed, skipped });
}
