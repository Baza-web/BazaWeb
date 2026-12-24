import { readFileSync } from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import ClipperLib from "clipper-lib";
import type { NecklaceDesign } from "./nameNecklace";

/**
 * The designs, in the order clients know them by. `thicken` widens every
 * stroke (thousandths of the letter size, per side): fine pen scripts would
 * otherwise be too thin to hold in metal, and it helps neighbouring letters
 * touch. `bar` holds the letters together with a thin bar along their feet,
 * for a font whose upright letters become unreadable when pushed together.
 * All fonts are under the SIL Open Font License, which allows
 * commercial use; the licences are kept next to the files.
 */
const DESIGNS: { file: string; fontName: string; thicken: number; bar?: true }[] = [
  { file: "OleoScriptSwashCaps-Bold.ttf", fontName: "Oleo Script", thicken: 0 },
  { file: "Italianno-Regular.ttf", fontName: "Italianno", thicken: 11 },
  { file: "GreatVibes-Regular.ttf", fontName: "Great Vibes", thicken: 9 },
  { file: "Lobster-Regular.ttf", fontName: "Lobster", thicken: 0 },
  { file: "Pacifico-Regular.ttf", fontName: "Pacifico", thicken: 0 },
  { file: "Allura-Regular.ttf", fontName: "Allura", thicken: 11 },
  { file: "Playball-Regular.ttf", fontName: "Playball", thicken: 5 },
  { file: "Norican-Regular.ttf", fontName: "Norican", thicken: 3 },
  { file: "MrDafoe-Regular.ttf", fontName: "Mr Dafoe", thicken: 3 },
  { file: "Parisienne-Regular.ttf", fontName: "Parisienne", thicken: 9 },
  { file: "Cookie-Regular.ttf", fontName: "Cookie", thicken: 6 },
  { file: "PirataOne-Regular.ttf", fontName: "Old English", thicken: 0, bar: true },
];

const FONT_DIR = path.join(process.cwd(), "src", "data", "necklace-fonts");
/** Letter size of the drawings, in the units of the finished path. */
const EM = 1000;
/** Clipper works in whole numbers; this keeps hundredths of a unit. */
const SCALE = 100;

type Point = { X: number; Y: number };

const loaded = new Map<string, fontkit.Font>();
function loadFont(file: string): fontkit.Font {
  let font = loaded.get(file);
  if (!font) {
    font = fontkit.create(readFileSync(path.join(FONT_DIR, file))) as fontkit.Font;
    loaded.set(file, font);
  }
  return font;
}

/** Turns one letter's curves into many short straight lines, placed at (dx, dy). */
function flatten(commands: { command: string; args: number[] }[], unit: number, dx: number, dy: number): Point[][] {
  const contours: Point[][] = [];
  let contour: Point[] = [];
  let x = 0;
  let y = 0;
  // Fonts count upwards, drawings downwards.
  const add = (px: number, py: number) =>
    contour.push({ X: Math.round((px + dx) * unit * SCALE), Y: Math.round(-(py + dy) * unit * SCALE) });
  for (const { command, args } of commands) {
    if (command === "moveTo") {
      if (contour.length > 2) contours.push(contour);
      contour = [];
      [x, y] = args;
      add(x, y);
    } else if (command === "lineTo") {
      [x, y] = args;
      add(x, y);
    } else if (command === "quadraticCurveTo" || command === "bezierCurveTo") {
      // A quadratic curve is a cubic one with these two handles.
      const [ex, ey] = args.slice(-2);
      const quad = command === "quadraticCurveTo";
      const ax = quad ? x + (2 / 3) * (args[0] - x) : args[0];
      const ay = quad ? y + (2 / 3) * (args[1] - y) : args[1];
      const bx = quad ? ex + (2 / 3) * (args[0] - ex) : args[2];
      const by = quad ? ey + (2 / 3) * (args[1] - ey) : args[3];
      const length = (Math.hypot(ax - x, ay - y) + Math.hypot(bx - ax, by - ay) + Math.hypot(ex - bx, ey - by)) * unit;
      const steps = Math.max(4, Math.ceil(Math.sqrt(length)));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        add(
          u * u * u * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex,
          u * u * u * y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey,
        );
      }
      x = ex;
      y = ey;
    }
  }
  if (contour.length > 2) contours.push(contour);
  return contours;
}

const { ctUnion, ctIntersection } = ClipperLib.ClipType;
const { pftNonZero } = ClipperLib.PolyFillType;
const areaOf = (shapes: Point[][]) => shapes.reduce((sum, s) => sum + ClipperLib.Clipper.Area(s), 0);

/** Joins overlapping shapes into one outline, so nothing is cut through where two letters meet. */
function join(shapes: Point[][]): Point[][] {
  const clipper = new ClipperLib.Clipper();
  clipper.AddPaths(shapes, ClipperLib.PolyType.ptSubject, true);
  const result: Point[][] = [];
  clipper.Execute(ctUnion, result, pftNonZero, pftNonZero);
  return result;
}

function widen(shapes: Point[][], by: number): Point[][] {
  if (!by) return shapes;
  const offset = new ClipperLib.ClipperOffset(2, 0.1 * SCALE);
  offset.AddPaths(shapes, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const result: Point[][] = [];
  offset.Execute(result, by * SCALE);
  return result;
}

const moveLeft = (shapes: Point[][], by: number) => shapes.map((s) => s.map(({ X, Y }) => ({ X: X - by, Y })));

/** The letter itself without its dot or accent: its largest closed shape. */
const bodyOf = (letter: Point[][]) =>
  letter.reduce<Point[]>((best, s) => (best.length && ClipperLib.Clipper.Area(best) >= ClipperLib.Clipper.Area(s) ? best : s), []);

/** How much two letters must overlap to hold together, and how far one may be moved to get there. */
const HOLD_AREA = 600 * SCALE * SCALE;
const MAX_MOVE = 180 * SCALE;
const MOVE_STEP = 6 * SCALE;

/** How far to slide a letter back so that it holds on to the one before it. 0 when it already does, or never would. */
function gapToClose(previous: Point[][], letter: Point[][]): number {
  const body = bodyOf(letter);
  for (let by = 0; by <= MAX_MOVE; by += MOVE_STEP) {
    const clipper = new ClipperLib.Clipper();
    clipper.AddPaths([bodyOf(previous)], ClipperLib.PolyType.ptSubject, true);
    clipper.AddPaths(moveLeft([body], by), ClipperLib.PolyType.ptClip, true);
    const shared: Point[][] = [];
    clipper.Execute(ctIntersection, shared, pftNonZero, pftNonZero);
    if (areaOf(shared) >= HOLD_AREA) return by;
  }
  return 0;
}

/** A thin bar at the feet of the letters, from the first to the last. */
function barUnder(letters: Point[][]): Point[][] {
  const xs = letters.flat().map((p) => p.X);
  if (xs.length === 0) return [];
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [-34 * SCALE, 10 * SCALE];
  return [[{ X: left, Y: top }, { X: right, Y: top }, { X: right, Y: bottom }, { X: left, Y: bottom }]];
}

/** The last drawings made, oldest first: a list of customers asks for the same ones again. */
const drawn = new Map<string, NecklaceDesign>();
const KEEP_DRAWN = 400;

function drawDesign(name: string, index: number): NecklaceDesign {
  const key = `${index} ${name}`;
  const design = drawn.get(key) ?? drawNew(name, index);
  drawn.delete(key);
  drawn.set(key, design);
  if (drawn.size > KEEP_DRAWN) drawn.delete(drawn.keys().next().value!);
  return design;
}

function drawNew(name: string, index: number): NecklaceDesign {
  const { file, fontName, thicken, bar } = DESIGNS[index];
  const blank: NecklaceDesign = { number: index + 1, fontName, path: "", width: 0, height: 0, parts: 0 };
  const font = loadFont(file);
  if (Array.from(name).some((ch) => !font.hasGlyphForCodePoint(ch.codePointAt(0)!))) return blank;

  const run = font.layout(name);
  const unit = EM / font.unitsPerEm;
  const letters: Point[][] = [];
  let pen = 0;
  let moved = 0;
  let previous: Point[][] = [];
  run.glyphs.forEach((glyph, i) => {
    const at = run.positions[i];
    // Letter by letter first: some fonts draw a letter from overlapping pieces.
    let letter = widen(join(flatten(glyph.path.commands as never, unit, pen + at.xOffset, at.yOffset)), thicken);
    letter = moveLeft(letter, moved);
    // A necklace has to hang together, so letters the font leaves apart are slid
    // up to each other. A space between two names stays a space.
    if (!bar && previous.length && letter.length) {
      const by = gapToClose(previous, letter);
      moved += by;
      letter = moveLeft(letter, by);
    }
    letters.push(...letter);
    previous = letter;
    pen += at.xAdvance;
  });

  const crafted = finish(bar ? [...letters, ...barUnder(letters)] : letters);
  if (!crafted) return blank;
  const plain = bar ? finish(letters) : null;
  return {
    ...blank,
    ...crafted,
    ...(plain ? { engraving: { path: plain.path, width: plain.width, height: plain.height } } : {}),
  };
}

/** One clean outline, moved to its own top left corner. */
function finish(letters: Point[][]): Pick<NecklaceDesign, "path" | "width" | "height" | "parts"> | null {
  const outline = ClipperLib.Clipper.CleanPolygons(join(letters), 0.15 * SCALE).filter((contour) => contour.length > 2);
  if (outline.length === 0) return null;

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const contour of outline)
    for (const { X, Y } of contour) {
      left = Math.min(left, X);
      right = Math.max(right, X);
      top = Math.min(top, Y);
      bottom = Math.max(bottom, Y);
    }
  const round = (n: number) => Math.round(n / (SCALE / 10)) / 10;
  return {
    path: outline.map((c) => `M${c.map((p) => `${round(p.X - left)} ${round(p.Y - top)}`).join("L")}Z`).join(""),
    width: round(right - left),
    height: round(bottom - top),
    // Outer edges run one way round, the holes inside letters the other.
    parts: outline.filter((contour) => ClipperLib.Clipper.Orientation(contour)).length,
  };
}

/** One design by its number, or null when there is no such number. */
export function drawNecklaceDesign(name: string, number: number): NecklaceDesign | null {
  return DESIGNS[number - 1] ? drawDesign(name, number - 1) : null;
}

/** Whether at least one design has all the letters of this name. */
export function canDrawName(name: string): boolean {
  return DESIGNS.some((_, index) => drawDesign(name, index).path);
}

/** For a list to choose from, without drawing anything. */
export const NECKLACE_DESIGN_NAMES = DESIGNS.map((d, index) => ({ number: index + 1, fontName: d.fontName }));

/** Every design for this (already cleaned) name, always all of them and in the same order. */
export function drawNecklaceDesigns(name: string): NecklaceDesign[] {
  return DESIGNS.map((_, index) => drawDesign(name, index));
}
