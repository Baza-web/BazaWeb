import type { CSSProperties } from "react";
import type { Hue } from "./gemColour";

/**
 * The marketplace wears the colour of the stone it shows. One light for
 * each hue of the colour chart, and the writing that can be read on it (at
 * least 4.5:1, checked in gemField.test.ts).
 */
export type GemField = { field: string; ink: string };

const INK = "#0b1018";
export const GEM_FIELDS: Record<Hue, GemField> = {
  red: { field: "#ff5f70", ink: INK },
  pink: { field: "#ff86b4", ink: INK },
  peach: { field: "#ffab91", ink: INK },
  orange: { field: "#ff8a2b", ink: INK },
  yellow: { field: "#ffd02b", ink: INK },
  lime: { field: "#b9ec4f", ink: INK },
  green: { field: "#2fcf93", ink: INK },
  teal: { field: "#35d6dd", ink: INK },
  blue: { field: "#6c9bff", ink: INK },
  violet: { field: "#9a85ff", ink: INK },
  purple: { field: "#c07bf0", ink: INK },
  magenta: { field: "#f763ad", ink: INK },
};
/** A piece whose colour nobody wrote, or with several: a quiet grey, never a guess. */
export const NO_COLOUR: GemField = { field: "#a9b6c8", ink: INK };

export const gemField = (hue: Hue | null | undefined): GemField => (hue ? GEM_FIELDS[hue] : NO_COLOUR);
/** Everything inside takes this colour, through bg-gem and text-gem-ink. */
export const gemStyle = ({ field, ink }: GemField) => ({ "--gem": field, "--gem-ink": ink }) as CSSProperties;
