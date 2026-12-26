/**
 * A view of a stone that buyers can turn, made from the seller's own video of
 * that stone and nothing else. "360 view" is said only when the video shows
 * one whole turn; anything else is a "Moving view", which goes back and forth.
 * Never made from photos: the sides nobody photographed would be invented.
 */

/** How many pictures are looked at to find the turn, and how small. */
export const LOOKS = 60;
export const LOOK_SIDE = 12; // coarse on purpose: the flashes in a stone change at every step, its shape doesn't
/** What is kept: tall files with 9 square pictures each. */
export const SPIN_FILES = 5;
export const SPIN_ROWS = 9;
export const SPIN_PICTURES = SPIN_FILES * SPIN_ROWS;
export const SPIN_SIDE = 640;
export const LONGEST_VIDEO = 60; // seconds
export const SHORTEST_VIDEO = 2;

export const spinName = (full: boolean) => (full ? "360 view" : "Moving view");

/** How different two small pictures are, 0 to 255. */
export function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i++) {
    if (i % 4 === 3) continue; // see-through is not a colour
    sum += Math.abs(a[i] - b[i]);
    n++;
  }
  return n === 0 ? 0 : sum / n;
}

const middle = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

/**
 * Where the first whole turn ends, as a part of the video (0 to 1), or null.
 * A whole turn: the stone comes back, step by step, to how it stood at the
 * start after looking very different in between, and then goes on the way it
 * began. The limits were set on real videos: stones on a turning plate, whole
 * and cut short, and stones moved about by hand.
 */
export function wholeTurn(looks: Uint8ClampedArray[]): number | null {
  const n = looks.length;
  if (n < 24) return null;
  const near = middle(looks.slice(2).map((p, i) => difference(looks[i], p)));
  if (near < 0.05) return null; // nothing moves
  const away = looks.map((p) => difference(looks[0], p));
  const farthest = Math.max(...away);
  if (farthest < near * 3) return null; // it only shakes
  for (let end = Math.ceil(n / 4); end < n; end++) {
    if (end + 1 < n && away[end + 1] < away[end]) continue; // still coming back
    if (away[end] > near * 3 || away[end] > farthest * 0.5) continue;
    if (!(away[end - 1] > away[end] && away[end - 2] > away[end - 1] && away[end - 4] > away[end - 2])) continue; // a jump, not a turn
    const goesOn = Array.from({ length: Math.min(4, n - 1 - end) }, (_, i) => difference(looks[i + 1], looks[end + 1 + i]));
    if (goesOn.some((d) => d > near * 2.6)) continue;
    // There and back the same way shows every side twice, not all of them once.
    const back = Array.from({ length: Math.floor(end / 2) - 2 }, (_, i) => difference(looks[i + 1], looks[end - i]));
    if (middle(back) < near * 1.5) continue;
    // The last picture stands one step before the end of the video.
    return end === n - 1 ? 1 : end / n;
  }
  return null;
}

/** The moments the kept pictures are taken from, in seconds. */
export const momentsOf = (duration: number, turn: number | null, count = SPIN_PICTURES) =>
  Array.from({ length: count }, (_, i) => ((turn ?? 1) * duration * (i + 0.5)) / count);

/** Which picture to show when it was moved this far: round and round, or back and forth. */
export function pictureAt(at: number, count: number, full: boolean): number {
  const i = Math.floor(at);
  if (full) return ((i % count) + count) % count;
  const there = 2 * (count - 1);
  const m = ((i % there) + there) % there;
  return m < count ? m : there - m;
}
