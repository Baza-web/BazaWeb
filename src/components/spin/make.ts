import { LONGEST_VIDEO, LOOKS, LOOK_SIDE, SHORTEST_VIDEO, SPIN_FILES, SPIN_ROWS, SPIN_SIDE, momentsOf, wholeTurn } from "@/lib/spin";

/** Said to the seller as it is. */
export class SpinProblem extends Error {}

const CANT_OPEN = "This video can't be opened here. Try one taken with your phone's own camera (MP4 or MOV).";

/** The seller's video, opened on their own device. It is never sent anywhere: only the pictures taken from it are. */
export async function openVideo(src: string): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  await new Promise<void>((done, fail) => {
    const timer = setTimeout(() => fail(new SpinProblem(CANT_OPEN)), 30_000);
    video.onloadeddata = () => (clearTimeout(timer), done());
    video.onerror = () => (clearTimeout(timer), fail(new SpinProblem(CANT_OPEN)));
    video.src = src;
    video.load();
  });
  if (!Number.isFinite(video.duration) || !video.videoWidth) throw new SpinProblem(CANT_OPEN);
  if (video.duration < SHORTEST_VIDEO) throw new SpinProblem("This video is too short. About 10 seconds is good.");
  if (video.duration > LONGEST_VIDEO) throw new SpinProblem("This video is longer than a minute. Cut it to the part where the piece turns, about 10 seconds.");
  // iPhones only move through a video that has played once.
  await video.play().then(() => video.pause(), () => {});
  return video;
}

export async function goTo(video: HTMLVideoElement, seconds: number) {
  if (Math.abs(video.currentTime - seconds) < 0.001 && video.readyState >= 2) return;
  await new Promise<void>((done, fail) => {
    const timer = setTimeout(() => fail(new SpinProblem("The video stopped half-way. Please try again.")), 15_000);
    video.onseeked = () => (clearTimeout(timer), done());
    video.currentTime = seconds;
  });
}

const paper = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, pen: canvas.getContext("2d", { willReadFrequently: width < SPIN_SIDE })! };
};

/** The square in the middle of the video. `closer` 1 is all of it, 2 half as wide. */
export function square(width: number, height: number, closer: number) {
  const side = Math.min(width, height) / closer;
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}

/** Every colour of the small picture is the average of what it stands for, the same in every browser. */
function small(pen: CanvasRenderingContext2D, side: number): Uint8ClampedArray {
  const { data } = pen.getImageData(0, 0, side, side);
  const block = side / LOOK_SIDE;
  const out = new Uint8ClampedArray(LOOK_SIDE * LOOK_SIDE * 4);
  for (let y = 0; y < LOOK_SIDE; y++) {
    for (let x = 0; x < LOOK_SIDE; x++) {
      const sum = [0, 0, 0];
      for (let j = 0; j < block; j++) for (let i = 0; i < block; i++) for (let c = 0; c < 3; c++) sum[c] += data[((y * block + j) * side + x * block + i) * 4 + c];
      for (let c = 0; c < 3; c++) out[(y * LOOK_SIDE + x) * 4 + c] = sum[c] / block / block;
    }
  }
  return out;
}

export type Square = ReturnType<typeof square>;
export type Made = { files: File[]; turn: boolean };

/**
 * Looks through the video for one whole turn, then takes the pictures: from
 * that turn, or from all of the video when there is none. Nothing is drawn,
 * cut out or made up: each picture is the video's own. `frame`: how much
 * closer than the middle square (1 to 3), or something that finds the square.
 */
export async function makeSpin(src: string, frame: number | ((video: HTMLVideoElement) => Promise<Square>), onStep: (part: number) => void, stopped: () => boolean): Promise<Made | null> {
  const video = await openVideo(src);
  try {
    const from = typeof frame === "number" ? square(video.videoWidth, video.videoHeight, frame) : await frame(video);
    const take = (pen: CanvasRenderingContext2D, y: number, side: number) => pen.drawImage(video, from.x, from.y, from.side, from.side, 0, y, side, side);
    const steps = LOOKS + SPIN_FILES * SPIN_ROWS;
    let step = 0;

    const look = paper(LOOK_SIDE * 12, LOOK_SIDE * 12);
    const looks: Uint8ClampedArray[] = [];
    for (let i = 0; i < LOOKS; i++) {
      await goTo(video, (video.duration * i) / LOOKS);
      if (stopped()) return null;
      take(look.pen, 0, look.canvas.width);
      looks.push(small(look.pen, look.canvas.width));
      onStep(++step / steps);
    }
    const found = wholeTurn(looks);
    const turn = found !== null && found * video.duration >= SHORTEST_VIDEO ? found : null; // nobody turns a stone round in a second

    const moments = momentsOf(video.duration, turn);
    const files: File[] = [];
    const tall = paper(SPIN_SIDE, SPIN_SIDE * SPIN_ROWS);
    for (let f = 0; f < SPIN_FILES; f++) {
      for (let row = 0; row < SPIN_ROWS; row++) {
        await goTo(video, moments[f * SPIN_ROWS + row]);
        if (stopped()) return null;
        take(tall.pen, row * SPIN_SIDE, SPIN_SIDE);
        onStep(++step / steps);
      }
      // Browsers that can't write WebP give a PNG when asked: much too large.
      let blob = await new Promise<Blob | null>((done) => tall.canvas.toBlob(done, "image/webp", 0.8));
      if (blob?.type !== "image/webp") blob = await new Promise<Blob | null>((done) => tall.canvas.toBlob(done, "image/jpeg", 0.8));
      if (!blob) throw new SpinProblem("The pictures couldn't be made. Please try again.");
      files.push(new File([blob], `turn-${f}.${blob.type === "image/webp" ? "webp" : "jpg"}`, { type: blob.type }));
    }
    return { files, turn: turn !== null };
  } finally {
    video.removeAttribute("src"); // gives the memory back
    video.load();
  }
}
