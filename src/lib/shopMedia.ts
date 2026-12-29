import "server-only";
import { unscopedDb } from "./db";
import { askStore, standIn } from "./shopifyShelf";
import { photoAt } from "./shopifyStones";
import { VIDEO, isShopFile, videoOf, type WithVideo } from "./shopVideo";

const LARGEST = 80 * 1024 * 1024;

/**
 * A photo or the video of a piece that follows Shopify, passed on to the
 * seller's browser, which makes the white background and the turning view
 * from it. Through here and not straight from Shopify, because a browser may
 * only take a picture apart when it comes from our own address. Nothing is
 * kept. Null: there is no such photo or video, or it can't be had now.
 */
export async function shopMedia(businessId: string, itemId: string, what: "video" | number): Promise<Response | null> {
  const stone = await unscopedDb.shopifyStone.findFirst({ where: { businessId, itemId, shelf: { active: true } }, select: { handle: true, shelf: { select: { store: true } }, item: { select: { images: true, ownCover: true } } } });
  if (!stone?.item) return null;
  const { store } = stone.shelf;
  const photos = stone.item.images.filter((src) => src !== stone.item!.ownCover);
  const address = what === "video" ? videoOf((await askStore<{ product: WithVideo | null }>(store, VIDEO, { handle: stone.handle })).product, store) : photos[what] ? photoAt(photos[what], 2000) : null;
  if (!address || !isShopFile(address, store)) return null;

  const from = new URL(address);
  const url = standIn() ? new URL(from.pathname, standIn()!) : from;
  const res = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(90_000) }).catch(() => null);
  const type = res?.headers.get("content-type")?.split(";")[0].trim() ?? "";
  const size = Number(res?.headers.get("content-length") ?? 0);
  // Only what an <img> or a <video> can show: never a page, and no SVG, which can hold a program.
  if (!res?.ok || !res.body || size > LARGEST || !(what === "video" ? /^video\/(mp4|webm|quicktime)$/ : /^image\/(jpeg|png|webp|gif)$/).test(type)) return null;
  let passed = 0;
  const body = res.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(part, out) {
        passed += part.length;
        if (passed > LARGEST) out.error(new Error("too large"));
        else out.enqueue(part);
      },
    }),
  );
  return new Response(body, { headers: { "content-type": type, "x-content-type-options": "nosniff", "cache-control": "private, max-age=600" } });
}
