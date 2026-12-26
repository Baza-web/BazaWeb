import { lightTable, placed } from "@/lib/cutout";
import { load, type Cut } from "./cutter";

/** Made by us, 1000 × 1000 each (AGENT EDITOR's design). The names are what the seller reads. */
export const BACKGROUNDS = [
  { key: "white", name: "White" },
  { key: "light-grey", name: "Light grey" },
  { key: "black", name: "Black" },
  { key: "cream", name: "Cream" },
  { key: "blue-velvet", name: "Blue velvet" },
  { key: "green-velvet", name: "Green velvet" },
  { key: "blush", name: "Blush" },
  { key: "marble", name: "Marble" },
] as const;
export type BackgroundKey = (typeof BACKGROUNDS)[number]["key"];
export const backgroundSrc = (key: BackgroundKey) => `/backgrounds/${key}.webp`;

export type Look = { background: BackgroundKey; zoom: number; turn: number; light: number; shadow: number };
export const FIRST_LOOK: Look = { background: "white", zoom: 1, turn: 0, light: 0, shadow: 50 };

export const SIZES = [
  { key: "post", name: "Instagram post", w: 1080, h: 1350 },
  { key: "story", name: "Story or status", w: 1080, h: 1920 },
  { key: "square", name: "Square, for WhatsApp", w: 1080, h: 1080 },
] as const;

const made = new Map<string, Promise<HTMLImageElement>>();
export const backgroundImage = (key: BackgroundKey) => {
  const src = backgroundSrc(key);
  if (!made.has(src)) made.set(src, load(src).catch((err) => { made.delete(src); throw err; }));
  return made.get(src)!;
};

/** The piece alone. Its pixels are the photo's own; only `light` may make them all a little brighter or darker. */
export function pieceAlone(cut: Cut, light: number): HTMLCanvasElement {
  const c = Object.assign(document.createElement("canvas"), { width: cut.photo.width, height: cut.photo.height });
  const pen = c.getContext("2d", { willReadFrequently: true })!;
  pen.drawImage(cut.photo, 0, 0);
  if (light !== 0) {
    const data = pen.getImageData(0, 0, c.width, c.height);
    const table = lightTable(light);
    for (let i = 0; i < data.data.length; i++) if (i % 4 !== 3) data.data[i] = table[data.data[i]];
    pen.putImageData(data, 0, 0);
  }
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(cut.mask, 0, 0);
  return c;
}

/** Draws the finished picture and says how a point of the photo's part lands on it. */
export function compose(to: HTMLCanvasElement, cut: Cut, piece: HTMLCanvasElement, background: HTMLImageElement, look: Look): DOMMatrix {
  const { width: w, height: h } = to;
  const pen = to.getContext("2d")!;
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.imageSmoothingQuality = "high";
  const cover = Math.max(w / background.naturalWidth, h / background.naturalHeight);
  pen.drawImage(background, (w - background.naturalWidth * cover) / 2, (h - background.naturalHeight * cover) / 2, background.naturalWidth * cover, background.naturalHeight * cover);

  const at = placed(cut.box, { w: cut.photo.width, h: cut.photo.height }, w, h, look.zoom);
  const place = new DOMMatrix().translate(at.x, at.y).rotate(look.turn).scale(at.scale).translate(-(cut.box.x + cut.box.w / 2), -(cut.box.y + cut.box.h / 2));
  if (look.shadow > 0) {
    // The piece itself is drawn far outside; only its shadow falls into the picture. Works in every browser, unlike filters.
    const away = 4 * w;
    const dark = look.background === "black" || look.background.endsWith("velvet") ? 0.75 : 0.42;
    for (const [down, soft, strong] of [[0.012, 0.012, 0.8], [0.035, 0.05, 0.7]]) {
      pen.save();
      pen.shadowColor = `rgba(12, 10, 20, ${((dark * strong * look.shadow) / 100).toFixed(3)})`;
      pen.shadowOffsetX = away;
      pen.shadowOffsetY = down * w;
      pen.shadowBlur = soft * w;
      pen.setTransform(new DOMMatrix().translate(-away, 0).multiply(place));
      pen.drawImage(piece, 0, 0);
      pen.restore();
    }
  }
  pen.setTransform(place);
  pen.drawImage(piece, 0, 0);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  return place;
}

export async function pictureFile(cut: Cut, look: Look, w: number, h: number, name = "photo.jpg"): Promise<File> {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  compose(c, cut, pieceAlone(cut, look.light), await backgroundImage(look.background), look);
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/jpeg", 0.9));
  if (!blob) throw new Error("no picture");
  return new File([blob], name, { type: "image/jpeg" });
}
