import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toPublicUrl } from "@/lib/instagram";
import { resolveTelegramAccount, publishToTelegram } from "@/lib/telegram";
import { recordBrandAccountError } from "@/lib/brandSocialAccounts";
import { notifyStaff } from "@/lib/notifications";

/**
 * Triggered every few minutes by a cron job on the server (see DEPLOY.md).
 * Publishes any Telegram post that a Creative scheduled, turned on
 * auto-publish for, and an Owner/Admin has approved — only once its
 * scheduled time has arrived. Mirrors publish-instagram/publish-facebook/
 * publish-pinterest exactly; see those for the shared reasoning.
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
      platform: "TELEGRAM",
      autoPublish: true,
      approvedById: { not: null },
      publishedToTelegramAt: null,
      scheduledAt: { lte: new Date() },
    },
    include: { createdBy: true, approvedBy: true },
  });

  let published = 0;
  let failed = 0;
  let skipped = 0;

  for (const post of duePosts) {
    const account = await resolveTelegramAccount(post.brandId);
    if (!account) {
      skipped++;
      continue;
    }

    try {
      if (post.images.length === 0) {
        throw new Error("This post has no image to publish.");
      }
      const { messageId } = await publishToTelegram({
        botToken: account.botToken,
        chatId: account.chatId,
        imageUrl: toPublicUrl(post.images[0]),
        caption: post.caption ?? "",
      });
      await db.socialPost.update({
        where: { id: post.id },
        data: { status: "POSTED", postedAt: new Date(), publishedToTelegramAt: new Date(), telegramMessageId: messageId, publishError: null },
      });
      published++;
      await notifyStaff(
        post.createdById,
        "SYSTEM",
        "Published to Telegram",
        `"${post.title}" was automatically posted to Telegram.`,
        "/creative",
      );
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : "Unknown error publishing to Telegram.";
      await db.socialPost.update({ where: { id: post.id }, data: { publishError: message } });
      await recordBrandAccountError(post.brandId, "TELEGRAM", message);
      await notifyStaff(
        post.approvedById!,
        "SYSTEM",
        "Telegram publish failed",
        `"${post.title}" failed to publish: ${message}`,
        `/creative/posts/${post.id}`,
      );
    }
  }

  return NextResponse.json({ checked: duePosts.length, published, failed, skipped });
}
