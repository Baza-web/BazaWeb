/**
 * The arithmetic of cutting a piece out of its photo. A mask is one byte for
 * every point, row by row: 0 = background, 255 = the piece. No imports and no
 * browser, so it is tested on its own.
 */
export type Box = { x: number; y: number; w: number; h: number };

const HALF = 128;

/** Keeps the piece and drops crumbs beside it: anything under a twentieth of the largest part. Changes `mask`. */
export function dropCrumbs(mask: Uint8Array, w: number, h: number): void {
  const part = new Int32Array(w * h);
  const sizes = [0];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] < HALF || part[start]) continue;
    const id = sizes.length;
    let size = 0;
    part[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < mask.length && !part[j] && mask[j] >= HALF) {
          part[j] = id;
          stack.push(j);
        }
      }
    }
    sizes.push(size);
  }
  const small = Math.max(...sizes) / 20;
  const near = new Uint8Array(w * h);
  // The soft edge belongs to the part it touches, so it is kept with it and dropped with it.
  for (let i = 0; i < mask.length; i++) if (part[i] && sizes[part[i]] >= small) near[i] = 1;
  for (let step = 0; step < 3; step++) {
    const grown = near.slice();
    for (let i = 0; i < mask.length; i++) {
      if (near[i]) continue;
      const x = i % w;
      if ((x > 0 && near[i - 1]) || (x < w - 1 && near[i + 1]) || (i >= w && near[i - w]) || (i + w < near.length && near[i + w])) grown[i] = 1;
    }
    near.set(grown);
  }
  for (let i = 0; i < mask.length; i++) if (!near[i]) mask[i] = 0;
}

/** Around everything that is the piece, or null when there is nothing. */
export function boxOf(mask: Uint8Array, w: number, h: number): Box | null {
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < HALF) continue;
    const x = i % w;
    const y = (i - x) / w;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** From one size of picture to another, with some room around it, never outside the picture. */
export function widen(box: Box, from: { w: number; h: number }, to: { w: number; h: number }, room: number): Box {
  const [kx, ky] = [to.w / from.w, to.h / from.h];
  const extra = Math.max(box.w * kx, box.h * ky) * room + 4;
  const x = Math.max(0, Math.floor(box.x * kx - extra));
  const y = Math.max(0, Math.floor(box.y * ky - extra));
  return { x, y, w: Math.min(to.w, Math.ceil((box.x + box.w) * kx + extra)) - x, h: Math.min(to.h, Math.ceil((box.y + box.h) * ky + extra)) - y };
}

/** A loose stone has no holes: a bright facet that was taken for background is part of it. Changes `mask`. */
export function fillInside(mask: Uint8Array, w: number, h: number): void {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const see = (i: number) => {
    if (!outside[i] && mask[i] < HALF) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) [x, (h - 1) * w + x].forEach(see);
  for (let y = 0; y < h; y++) [y * w, y * w + w - 1].forEach(see);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    if (x > 0) see(i - 1);
    if (x < w - 1) see(i + 1);
    if (i >= w) see(i - w);
    if (i + w < mask.length) see(i + w);
  }
  for (let i = 0; i < mask.length; i++) {
    if (outside[i] || mask[i] === 255) continue;
    const x = i % w;
    const edge = x === 0 || x === w - 1 || i < w || i + w >= mask.length || outside[i - 1] || outside[i + 1] || outside[i - w] || outside[i + w];
    if (!edge) mask[i] = 255;
  }
}

/** A clean edge: the last of the old background around the piece goes, and what is nearly the piece is the piece. Changes `mask`. */
export function sharpen(mask: Uint8Array): void {
  const table = Uint8Array.from({ length: 256 }, (_, v) => {
    const t = Math.min(1, Math.max(0, (v / 255 - 0.35) / 0.4));
    return Math.round(t * t * (3 - 2 * t) * 255);
  });
  for (let i = 0; i < mask.length; i++) mask[i] = table[mask[i]];
}

/** How bright every value becomes. `light` from -15 to 15 percent: the same for red, green and blue, so the colour stays. */
export const lightTable = (light: number) => Uint8ClampedArray.from({ length: 256 }, (_, v) => v * (1 + Math.min(15, Math.max(-15, light)) / 100));

export type Frame = { scale: number; x: number; y: number };

/**
 * Where the piece goes in a picture of `w` × `h`: in the middle, all of it, with
 * air around. One cut off by the edge of its own photo (a chain) stays at that edge,
 * so it never floats with a straight cut.
 */
export function placed(box: Box, photo: { w: number; h: number }, w: number, h: number, zoom: number): Frame {
  const fits = Math.min((w * 0.74) / box.w, (h * 0.74) / box.h);
  const scale = Math.min(fits * zoom, w / box.w, h / box.h);
  const near = 3;
  const place = (at: number, size: number, whole: number, room: number) => {
    const starts = at <= near;
    const ends = at + size >= whole - near;
    if (starts && !ends) return (size * scale) / 2;
    if (ends && !starts) return room - (size * scale) / 2;
    return room / 2;
  };
  return { scale, x: place(box.x, box.w, photo.w, w), y: place(box.y, box.h, photo.h, h) };
}
