/**
 * Name necklace designs: what the page, the client's picture, the workshop
 * sheet and the cutting file all share. The outlines themselves are drawn on
 * the server (src/lib/nameNecklaceOutlines.ts), once, so what the client
 * chooses is exactly what is printed and cut.
 */
export const MAX_NECKLACE_NAME = 24;

export const NECKLACE_MM = { min: 3, max: 150, default: 40 };

/** One of the numbered designs, drawn for one name. */
export type NecklaceDesign = {
  /** What the client answers with. Never renumber: old messages from clients refer to it. */
  number: number;
  fontName: string;
  /** SVG path data inside a box of `width` x `height`. Empty when the font lacks a letter of this name. */
  path: string;
  width: number;
  height: number;
  /** How many separate bits of metal it would be (the dot of an i is one). */
  parts: number;
  /** Set only when the engraved version differs: a plate needs no bar to hold the letters together. */
  engraving?: { path: string; width: number; height: number };
};

/** As much of a design as it takes to show it. */
export type DrawnDesign = Pick<NecklaceDesign, "number" | "fontName" | "path" | "width" | "height">;

/** Cut out of metal, or engraved into a plate. */
export type NecklaceMaking = "crafting" | "engraving";

export const NECKLACE_MAKING: Record<NecklaceMaking, { label: string; hint: string; onSheet: string }> = {
  crafting: { label: "Crafting", hint: "The name itself is cut out of metal", onSheet: "Crafting: cut the name out of metal" },
  engraving: { label: "Engraving", hint: "The name is engraved into a plate or pendant", onSheet: "Engraving: engrave the name into the plate" },
};

/** The design as it has to be drawn for this way of making it. */
export function designFor(design: NecklaceDesign, making: NecklaceMaking): NecklaceDesign {
  return making === "engraving" && design.engraving ? { ...design, ...design.engraving } : design;
}

/** Printed under the 50 mm line on every sheet. */
export const MEASURE_CHECK = "This line must measure 50 mm. If it does not, print again at 100% (actual size).";

/** What the workshop reads, the same on the printed sheet and in the PDF. */
export function workshopText(design: NecklaceDesign, making: NecklaceMaking, widthMm: number) {
  return {
    size: `Design ${design.number} (${design.fontName}), ${formatMm(widthMm)} mm wide, ${formatMm(necklaceHeightMm(design, widthMm))} mm high`,
    making: NECKLACE_MAKING[making].onSheet,
    parts: making === "crafting" && design.parts > 1 ? `${design.parts} separate parts to join, for example the dot of an i.` : null,
    check: MEASURE_CHECK,
  };
}

/** The name as it will be drawn: one line, no doubled spaces, not too long. */
export function cleanNecklaceName(raw: string | undefined): string {
  const oneLine = (raw ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  return Array.from(oneLine).slice(0, MAX_NECKLACE_NAME).join("").trim();
}

/** Drawing a long name takes the server a second, so a buyer's are shorter than the workshop's. */
export const LONGEST_LETTERING = 16;
export const cleanLettering = (typed: string) => cleanNecklaceName(typed).slice(0, LONGEST_LETTERING).trim();

/** What is wanted on a piece, in a message or a notice. */
export const letteringWords = (text: string, design: number | null) => `“${text}”${design ? `, design ${design}` : ""}`;

/**
 * The width to make, from the side that was typed. A design is only ever
 * scaled in proportion, and neither side may outgrow the A4 workshop sheet.
 */
export function necklaceWidthMm(design: Pick<NecklaceDesign, "width" | "height">, side: "width" | "height", mm: number): number {
  const ratio = design.width / design.height;
  const asked = !Number.isFinite(mm) || mm <= 0 ? NECKLACE_MM.default : side === "height" ? mm * ratio : mm;
  const largest = Math.min(NECKLACE_MM.max, NECKLACE_MM.max * ratio);
  return Math.round(Math.min(largest, Math.max(NECKLACE_MM.min, asked)) * 100) / 100;
}

/** "45", "12.5": a size as people write it. */
export function formatMm(mm: number): string {
  return String(Math.round(mm * 10) / 10);
}

export function necklaceHeightMm(design: Pick<NecklaceDesign, "width" | "height">, widthMm: number): number {
  return Math.round(((design.height * widthMm) / design.width) * 100) / 100;
}

/** A file name every phone and computer accepts, whatever the name contains. */
export function necklaceFileName(name: string, suffix: string): string {
  const safe = name.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${safe || "name"}-${suffix}`;
}

/** The editable file: one closed outline per part, at its real size in millimetres. */
export function necklaceSvgFile(design: NecklaceDesign, widthMm: number): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${necklaceHeightMm(design, widthMm)}mm" ` +
    `viewBox="0 0 ${design.width} ${design.height}"><path d="${design.path}" fill="#000" fill-rule="evenodd"/></svg>\n`
  );
}
