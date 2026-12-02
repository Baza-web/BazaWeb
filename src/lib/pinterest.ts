import "server-only";
import { getBrandAccount } from "./brandSocialAccounts";

const API_BASE = "https://api.pinterest.com/v5";

/**
 * Pinterest-only — no deployment-wide env var fallback, unlike Instagram/
 * Facebook, since Pinterest never had a global single-account setup to stay
 * backward-compatible with. Every brand connects its own board from day one.
 */
export async function resolvePinterestAccount(brandId: string): Promise<{ accessToken: string; boardId: string } | null> {
  const brandAccount = await getBrandAccount(brandId, "PINTEREST");
  if (!brandAccount) return null;
  return { accessToken: brandAccount.accessToken, boardId: brandAccount.externalAccountId };
}

export async function pinterestConfigured(brandId: string) {
  return (await resolvePinterestAccount(brandId)) !== null;
}

/**
 * Creates a single Pin on the connected board via the Pins API.
 * https://developers.pinterest.com/docs/api/v5/#operation/pins/create
 */
export async function publishToPinterest(params: {
  accessToken: string;
  boardId: string;
  imageUrl: string;
  title: string;
  caption: string;
}): Promise<{ pinId: string }> {
  const res = await fetch(`${API_BASE}/pins`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${params.accessToken}` },
    body: JSON.stringify({
      board_id: params.boardId,
      title: params.title,
      description: params.caption,
      media_source: { source_type: "image_url", url: params.imageUrl },
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data?.message || data?.error || "Failed to publish to Pinterest.");
  }
  return { pinId: data.id };
}
