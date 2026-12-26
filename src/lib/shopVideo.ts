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

/** The address of the product's first video, from /products/<handle>.js. Null when it has none. */
export function videoOf(product: unknown, store: string): string | null {
  const media = (product as { media?: unknown } | null)?.media;
  for (const m of Array.isArray(media) ? media : []) {
    const { media_type, sources } = (m ?? {}) as { media_type?: unknown; sources?: unknown };
    if (media_type !== "video" || !Array.isArray(sources)) continue;
    const good = (sources as { url?: unknown; mime_type?: unknown; width?: unknown; height?: unknown }[])
      .filter((s) => typeof s?.url === "string" && s.mime_type === "video/mp4")
      .map((s) => ({ url: (s.url as string).replace(/^\/\//, "https://"), side: Math.min(Number(s.width) || 0, Number(s.height) || 0) }))
      .filter((s) => isShopFile(s.url, store))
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
