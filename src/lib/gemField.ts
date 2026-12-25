import type { CSSProperties } from "react";
import type { Hue } from "./gemColour";

/**
 * The marketplace wears the colour of the stone it shows. One flat colour for
 * each hue of the colour chart, and the writing that can be read on it (at
 * least 4.5:1, checked in gemField.test.ts).
 */
export type GemField = { field: string; ink: string };

const WHITE = "#ffffff";
export const GEM_FIELDS: Record<Hue, GemField> = {
  red: { field: "#c90f2c", ink: WHITE },
  pink: { field: "#ff86b4", ink: "#3b0420" },
  peach: { field: "#ffab91", ink: "#3a0d08" },
  orange: { field: "#ff8a2b", ink: "#331400" },
  yellow: { field: "#ffd02b", ink: "#2b1a00" },
  lime: { field: "#b9ec4f", ink: "#0b2a12" },
  green: { field: "#00573c", ink: WHITE },
  teal: { field: "#00757c", ink: WHITE },
  blue: { field: "#2453f5", ink: WHITE },
  violet: { field: "#5a3be0", ink: WHITE },
  purple: { field: "#8429bd", ink: WHITE },
  magenta: { field: "#bd1078", ink: WHITE },
};
/** A piece whose colour nobody wrote, or with several: a quiet grey, never a guess. */
export const NO_COLOUR: GemField = { field: "#dfe4ec", ink: "#101318" };

export const gemField = (hue: Hue | null | undefined): GemField => (hue ? GEM_FIELDS[hue] : NO_COLOUR);
/** Everything inside takes this colour, through bg-gem and text-gem-ink. */
export const gemStyle = ({ field, ink }: GemField) => ({ "--gem": field, "--gem-ink": ink }) as CSSProperties;
