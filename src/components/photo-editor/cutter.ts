import { boxOf, dropCrumbs, fillInside, sharpen, widen, type Box } from "@/lib/cutout";

/** A new version of the files goes in a new folder; see the README there. */
const FOLDER = "/cutout/1";
const FIND = 320;
const CUT = 768;
/** Room enough to come back from a slow phone, not to wait for ever. */
const PATIENCE = 180_000;

export type Progress = { words: string; part: number | null };
export type Cut = {
  /** The part of the photo with the piece in it, as it was taken. */
  photo: HTMLCanvasElement;
  /** Opaque where the piece is. The seller can put it right by hand. */
  mask: HTMLCanvasElement;
  /** The piece inside that part. */
  box: Box;
};
export class CutProblem extends Error {}

type Answer = { mask: Uint8Array; size: number; sure: number };

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const penOf = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;

export async function load(src: string): Promise<HTMLImageElement> {
  const picture = new Image();
  if (/^https?:/.test(src) && new URL(src).origin !== location.origin) picture.crossOrigin = "anonymous";
  picture.src = src;
  await picture.decode();
  return picture;
}

/** A part of a picture, as the worker wants it: a small square, whatever its shape was. */
function read(source: CanvasImageSource, part: Box, size: number): Uint8ClampedArray {
  const c = canvas(size, size);
  const pen = penOf(c);
  pen.imageSmoothingQuality = "high";
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, size, size);
  pen.drawImage(source, part.x, part.y, part.w, part.h, 0, 0, size, size);
  return pen.getImageData(0, 0, size, size).data;
}

/** The masks as an opaque-or-not picture, at the size of the photo's part. */
function maskCanvas(mask: Uint8Array, size: number, w: number, h: number): HTMLCanvasElement {
  const small = canvas(size, size);
  const data = penOf(small).createImageData(size, size);
  for (let i = 0; i < mask.length; i++) data.data[4 * i + 3] = mask[i];
  penOf(small).putImageData(data, 0, 0);
  const large = canvas(w, h);
  const pen = penOf(large);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(small, 0, 0, large.width, large.height);
  return large;
}

export function maskBox(mask: HTMLCanvasElement): Box | null {
  const { data } = penOf(mask).getImageData(0, 0, mask.width, mask.height);
  const bytes = new Uint8Array(mask.width * mask.height);
  for (let i = 0; i < bytes.length; i++) bytes[i] = data[4 * i + 3];
  return boxOf(bytes, mask.width, mask.height);
}

/**
 * Cuts pieces out, one at a time, in a worker so the page stays quick. The
 * photo never leaves the browser. A phone too weak for the exact cut gets the
 * quick one instead.
 */
export class Cutter {
  private worker: Worker | null = null;
  private waiting: { id: number; done: (a: Answer) => void; fail: (e: Error) => void } | null = null;
  private count = 0;
  private weak = false;
  private onProgress: (p: Progress) => void = () => {};

  private ask(name: "find" | "cut", rgba: Uint8ClampedArray): Promise<Answer> {
    if (!this.worker) {
      try {
        this.worker = new Worker(`${FOLDER}/worker.js`, { type: "module" });
      } catch {
        throw new CutProblem("This browser is too old to cut a photo out. Try the newest version, or another phone.");
      }
      this.worker.onmessage = ({ data }) => {
        if ("loading" in data) return this.onProgress({ words: "Getting the tool ready. Only the first time.", part: data.loading });
        if ("working" in data) return this.onProgress({ words: "Cutting it out. This can take half a minute.", part: null });
        const w = this.waiting;
        if (!w || w.id !== data.id) return;
        this.waiting = null;
        if (data.error) w.fail(new Error(data.error));
        else w.done(data);
      };
      this.worker.onerror = () => this.stop(new Error("stopped"));
    }
    const id = ++this.count;
    const { worker } = this;
    return new Promise<Answer>((done, fail) => {
      const timer = setTimeout(() => this.stop(new Error("slow")), PATIENCE);
      const end = <T,>(go: (v: T) => void) => (v: T) => (clearTimeout(timer), go(v));
      this.waiting = { id, done: end(done), fail: end(fail) };
      worker.postMessage({ id, name, rgba }, [rgba.buffer]);
    });
  }

  /** Also frees the memory it took, which is a lot on a phone. */
  stop(why: Error = new Error("closed")) {
    this.worker?.terminate();
    this.worker = null;
    const w = this.waiting;
    this.waiting = null;
    w?.fail(why);
  }

  /** Roughly where the piece is in a photo or in the picture a video stands at. Null: not seen. */
  async where(source: HTMLImageElement | HTMLVideoElement): Promise<Box | null> {
    const whole = source instanceof HTMLVideoElement ? { w: source.videoWidth, h: source.videoHeight } : { w: source.naturalWidth, h: source.naturalHeight };
    const found = await this.ask("find", read(source, { x: 0, y: 0, ...whole }, FIND));
    dropCrumbs(found.mask, FIND, FIND);
    const rough = found.sure > 0.5 ? boxOf(found.mask, FIND, FIND) : null;
    return rough && widen(rough, { w: FIND, h: FIND }, whole, 0);
  }

  async cutOut(picture: HTMLImageElement, loose: boolean, onProgress: (p: Progress) => void): Promise<Cut> {
    this.onProgress = onProgress;
    onProgress({ words: "Looking for the piece", part: null });
    const whole = { w: picture.naturalWidth, h: picture.naturalHeight };
    const nothing = "We couldn't see where the piece is. Try a photo with the piece larger and a plain background.";
    let found: Answer;
    try {
      found = await this.ask("find", read(picture, { x: 0, y: 0, ...whole }, FIND));
    } catch (err) {
      if (err instanceof CutProblem || (err as Error).message === "closed") throw err;
      throw new CutProblem((err as Error).message === "download" ? "The tool didn't load. Check your connection and try again." : "That didn't work on this phone. Your own photo is still there.");
    }
    dropCrumbs(found.mask, FIND, FIND);
    const rough = found.sure > 0.5 ? boxOf(found.mask, FIND, FIND) : null;
    if (!rough) throw new CutProblem(nothing);
    const part = widen(rough, { w: FIND, h: FIND }, whole, 0.14);

    let exact: Answer | null = null;
    if (!this.weak) {
      try {
        exact = await this.ask("cut", read(picture, part, CUT));
      } catch (err) {
        if ((err as Error).message === "closed") throw err;
        this.weak = (err as Error).message !== "download";
        this.stop();
      }
    }
    if (!exact || exact.sure < 0.5) exact = await this.ask("find", read(picture, part, FIND)).catch(() => { throw new CutProblem("That didn't work on this phone. Your own photo is still there."); });
    const { mask, size } = exact;
    dropCrumbs(mask, size, size);
    if (loose) fillInside(mask, size, size);
    sharpen(mask);
    const box = boxOf(mask, size, size);
    if (!box) throw new CutProblem(nothing);

    const photo = canvas(part.w, part.h);
    penOf(photo).drawImage(picture, part.x, part.y, part.w, part.h, 0, 0, part.w, part.h);
    return { photo, mask: maskCanvas(mask, size, part.w, part.h), box: widen(box, { w: size, h: size }, { w: part.w, h: part.h }, 0) };
  }
}
