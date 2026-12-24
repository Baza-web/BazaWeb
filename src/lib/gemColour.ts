/**
 * The marketplace's colour chart: twelve hues across, light to deep down.
 * A piece finds its square from the words its owner wrote ("Royal blue",
 * "Pinkish red"), so it is a way to look around, never a colour grade.
 * No database here, so it can be tested on its own.
 */
export const HUES = ["red", "pink", "peach", "orange", "yellow", "lime", "green", "teal", "blue", "violet", "purple", "magenta"] as const;
export type Hue = (typeof HUES)[number];
export const DEPTHS = ["light", "medium", "deep"] as const;
export type Depth = (typeof DEPTHS)[number];
export type GemColour = { hue: Hue; depth: Depth | null };

/** Trade words and stones whose name says the colour. The hue names themselves are added below. */
const WORDS: Record<string, Hue> = {
  crimson: "red", scarlet: "red", ruby: "red", rose: "pink",
  padparadscha: "peach", salmon: "peach", coral: "peach", morganite: "peach",
  mandarin: "orange", spessartine: "orange", hessonite: "orange",
  gold: "yellow", golden: "yellow", canary: "yellow", lemon: "yellow", citrine: "yellow",
  olive: "lime", peridot: "lime", chartreuse: "lime",
  emerald: "green", tsavorite: "green", mint: "green",
  turquoise: "teal", cyan: "teal", aqua: "teal", indicolite: "teal", paraiba: "teal",
  cornflower: "blue", navy: "blue", aquamarine: "blue",
  indigo: "violet", tanzanite: "violet", iolite: "violet", lavender: "violet",
  amethyst: "purple", lilac: "purple",
  fuchsia: "magenta", rhodolite: "magenta", rubellite: "magenta",
  ...Object.fromEntries(HUES.map((h) => [h, h])),
};
const LIGHT = /\b(light|pale|pastel|soft|baby|sky|mint|lavender|lilac|aquamarine|morganite)\b/;
const DEEP = /\b(deep|dark|royal|navy|intense|rich|pigeon)\b/;
/** Metals, cuts and stones with more than one colour say nothing about where a piece belongs. */
const NOT_A_COLOUR = /\b(white|yellow|rose|pink|red|green)[- ]gold\b|\brose[- ]cut\b|\bemerald[- ]?cut\b|\bemerald shape\b/g;
const SEVERAL = /\b(parti|bi|multi)[- ]?colou?r|\bcolou?r[- ]?(change|shift)/;

function read(text: string | null | undefined): GemColour | null | "several" {
  if (!text) return null;
  const said = text.toLowerCase().replace(NOT_A_COLOUR, " ");
  if (SEVERAL.test(said)) return "several";
  // "Pinkish red" is red and "violet-blue" is blue: the last word names the colour, "-ish" words only shade it.
  const hue = said.split(/[^a-z]+/).reverse().map((w) => WORDS[w.replace(/s$/, "")]).find(Boolean);
  return hue ? { hue, depth: LIGHT.test(said) ? "light" : DEEP.test(said) ? "deep" : null } : null;
}

/** From the colour the owner stated, else the kind of stone, else the piece's name; null when none of them says. */
export function gemColour(piece: { color?: string | null; gemstoneType?: string | null; name?: string | null }): GemColour | null {
  // In a name, "gold" is the metal; only as a stated colour does it mean a yellow stone.
  for (const text of [piece.color, piece.gemstoneType, piece.name?.replace(/\b((white|yellow|rose|pink|red|green)[- ])?gold\b/gi, " ")]) {
    const found = read(text);
    if (found === "several") return null;
    if (found) return found;
  }
  return null;
}

/** "blue" or "blue-deep" from the address; anything else is ignored. */
export function parseColour(text: string): GemColour | null {
  const [hue, depth] = text.split("-");
  if (!(HUES as readonly string[]).includes(hue)) return null;
  return { hue: hue as Hue, depth: (DEPTHS as readonly string[]).includes(depth) ? (depth as Depth) : null };
}
export const colourParam = (c: GemColour) => (c.depth ? `${c.hue}-${c.depth}` : c.hue);

const title = (word: string) => word[0].toUpperCase() + word.slice(1);
export const hueLabel = (hue: Hue) => title(hue);
export const colourLabel = (c: GemColour) => title([c.depth === "medium" ? null : c.depth, c.hue].filter(Boolean).join(" "));

/** How far a piece is from the square that was tapped: 0 is that square, null is not even a neighbour. */
export function colourDistance(wanted: GemColour, piece: GemColour | null): number | null {
  if (!piece) return null;
  const across = Math.abs(HUES.indexOf(wanted.hue) - HUES.indexOf(piece.hue));
  const hues = Math.min(across, HUES.length - across); // the chart is a circle: magenta sits next to red
  if (hues > 1) return null;
  const row = (d: Depth | null) => DEPTHS.indexOf(d ?? "medium");
  return hues * 10 + (wanted.depth ? Math.abs(row(wanted.depth) - row(piece.depth)) : 0);
}
