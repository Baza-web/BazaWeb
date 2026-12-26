import type { Box } from "./cutout";

/** Which of a product's videos and photos can be used here. No internet, so it can be tested on its own; src/lib/shopMedia.ts does the reading. */

/** Shopify keeps every video in a few sizes. Pictures of a turning view are 640 wide, so more than that is only waiting. */
const WIDE_ENOUGH = 640;

/** Where Shopify keeps files: its own address, or the shop's under /cdn/. Never anywhere else. */
export function isShopFile(address: string, store: string): boolean {
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.port || url.username) return false;
    return url.hostname === "cdn.shopify.com" || (url.hostname === store && url.pathname.startsWith("/cdn/"));
  } catch {
    return false;
  }
}

/** What to ask the store's Storefront API. Only a video has sources. */
export const VIDEO = "query ($handle: String!) { product(handle: $handle) { media(first: 20) { nodes { ... on Video { sources { url mimeType width height } } } } } }";
export type WithVideo = { media: { nodes: { sources?: { url: string; mimeType: string; width: number; height: number }[] }[] } };

/** The address of the product's first video. Null when it has none. */
export function videoOf(product: WithVideo | null, store: string): string | null {
  for (const { sources = [] } of product?.media.nodes ?? []) {
    const good = sources
      .filter((s) => s.mimeType === "video/mp4" && isShopFile(s.url, store))
      .map((s) => ({ url: s.url, side: Math.min(s.width, s.height) }))
      .sort((a, b) => a.side - b.side);
    const best = good.find((s) => s.side >= WIDE_ENOUGH) ?? good.at(-1);
    if (best) return best.url;
  }
  return null;
}

/**
 * The square of the video to keep, around the piece: `boxes` say where it was
 * seen at a few moments. Never closer than half the video, which would only be
 * blurred, and never outside it.
 */
export function squareAround(boxes: Box[], w: number, h: number): { x: number; y: number; side: number } {
  const most = Math.min(w, h);
  if (boxes.length === 0) return { x: (w - most) / 2, y: (h - most) / 2, side: most };
  const [left, top] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  const [right, bottom] = [Math.max(...boxes.map((b) => b.x + b.w)), Math.max(...boxes.map((b) => b.y + b.h))];
  const side = Math.min(most, Math.max(most / 2, Math.max(right - left, bottom - top) * 1.35));
  const inside = (middle: number, whole: number) => Math.min(whole - side, Math.max(0, middle - side / 2));
  return { x: inside((left + right) / 2, w), y: inside((top + bottom) / 2, h), side };
}
