import assert from "node:assert/strict";
import { test } from "node:test";
import { isShopFile, squareAround, videoOf } from "../shopVideo";

const cdn = "https://cdn.shopify.com/videos/c/vp/a/a";
const source = (name: string, width: number, height: number, mime_type = "video/mp4") => ({ url: `${cdn}.${name}`, mime_type, width, height });

test("the smallest video that is wide enough, never the streaming list", () => {
  const sources = [source("480.mp4", 310, 480), source("1080.mp4", 698, 1080), source("720.mp4", 464, 720), source("m3u8", 698, 1080, "application/x-mpegURL")];
  assert.equal(videoOf({ media: [{ media_type: "image" }, { media_type: "video", sources }] }, "shop.com"), `${cdn}.1080.mp4`);
  assert.equal(videoOf({ media: [{ media_type: "video", sources: sources.slice(0, 1) }] }, "shop.com"), `${cdn}.480.mp4`);
});

test("no video, or one from somewhere else, is none", () => {
  for (const product of [null, {}, { media: "x" }, { media: [null, { media_type: "video" }, { media_type: "external_video", sources: [source("a.mp4", 700, 700)] }] }]) assert.equal(videoOf(product, "shop.com"), null);
  assert.equal(videoOf({ media: [{ media_type: "video", sources: [{ url: "https://10.0.0.1/a.mp4", mime_type: "video/mp4", width: 700, height: 700 }] }] }, "shop.com"), null);
});

test("files only from Shopify or the shop's own file folder", () => {
  assert.ok(isShopFile("https://cdn.shopify.com/s/files/1/a.jpg", "shop.com"));
  assert.ok(isShopFile("https://shop.com/cdn/shop/videos/a.mp4", "shop.com"));
  for (const bad of ["http://cdn.shopify.com/a", "https://cdn.shopify.com.evil.com/a", "https://cdn.shopify.com:8443/a", "https://x@cdn.shopify.com/a", "https://shop.com/admin", "https://other.com/cdn/a", "nothing"]) assert.ok(!isShopFile(bad, "shop.com"), bad);
});

test("the square goes round the piece and stays in the video", () => {
  assert.deepEqual(squareAround([], 720, 1280), { x: 0, y: 280, side: 720 });
  const s = squareAround([{ x: 500, y: 900, w: 200, h: 200 }, { x: 480, y: 900, w: 200, h: 220 }], 720, 1280);
  assert.equal(s.side, 360);
  assert.equal(s.x, 360); // against the edge
  assert.ok(s.y >= 0 && s.y + s.side <= 1280 && Math.abs(s.y + s.side / 2 - 1010) < 1);
  assert.deepEqual(squareAround([{ x: 0, y: 0, w: 720, h: 1280 }], 720, 1280).side, 720);
});
