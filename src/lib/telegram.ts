import "server-only";
import { getBrandAccount } from "./brandSocialAccounts";

/**
 * Telegram-only — no deployment-wide env var fallback (Telegram never had a
 * global single-account setup). externalAccountId stores the channel's chat
 * id (e.g. "@mychannel" or "-1001234567890"); the bot must already be an
 * admin of that channel before this works — that's a one-time step the
 * person does in Telegram itself, not something this app can do for them.
 */
export async function resolveTelegramAccount(brandId: string): Promise<{ botToken: string; chatId: string } | null> {
  const brandAccount = await getBrandAccount(brandId, "TELEGRAM");
  if (!brandAccount) return null;
  return { botToken: brandAccount.accessToken, chatId: brandAccount.externalAccountId };
}

export async function telegramConfigured(brandId: string) {
  return (await resolveTelegramAccount(brandId)) !== null;
}

/**
 * Posts a single photo + caption to a Telegram channel via the Bot API's
 * sendPhoto method, which accepts a public image URL directly (Telegram
 * fetches it itself — same reasoning as Instagram/Facebook's toPublicUrl).
 * https://core.telegram.org/bots/api#sendphoto
 */
export async function publishToTelegram(params: {
  botToken: string;
  chatId: string;
  imageUrl: string;
  caption: string;
}): Promise<{ messageId: string }> {
  const res = await fetch(`https://api.telegram.org/bot${params.botToken}/sendPhoto`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: params.chatId, photo: params.imageUrl, caption: params.caption }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data?.description || "Failed to publish to Telegram.");
  }
  return { messageId: String(data.result.message_id) };
}
