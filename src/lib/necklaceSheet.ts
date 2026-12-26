import { NECKLACE_MAKING, NECKLACE_MM, cleanNecklaceName, designFor, formatMm, necklaceHeightMm, necklaceWidthMm, type NecklaceDesign, type NecklaceMaking } from "./nameNecklace";

/**
 * Many clients' necklaces on as few A4 pages as possible, each at its real
 * size. The printed page, the PDF and the cutting file all follow what is
 * worked out here, in millimetres.
 */
export const MAX_NECKLACE_LIST = 60;
export const MAX_NECKLACE_LIST_NOTE = 60;

/** One customer on the list. The width stays as typed, so it can be edited. */
export type NecklaceRow = { id: string; name: string; design: number | null; widthMm: string; making: NecklaceMaking; note: string; orderId: string | null };
/** The order a necklace is made for. `open`: this person may open it; only then is its customer told. */
export type NecklaceOrder = { id: string; number: string; label: string; open: boolean };
/** `orders` are the ones the necklaces in these lists belong to. */
export type NecklaceLists = { rows: NecklaceRow[]; printed: NecklaceRow[]; orders: NecklaceOrder[] };
export type NecklaceEdit = Partial<Pick<NecklaceRow, "design" | "widthMm" | "making" | "note" | "orderId">>;
export type NecklaceEdits = Record<string, NecklaceEdit>;

/** Rows from a browser: what is not a name with an id we gave is left out, and every value is one the list can hold. Never with an order. */
export function readNecklaceRows(value: unknown): NecklaceRow[] {
  return (Array.isArray(value) ? value : [])
    .filter((r) => r && /^[0-9a-f-]{36}$/.test(String(r.id)) && typeof r.name === "string" && cleanNecklaceName(r.name))
    .slice(0, MAX_NECKLACE_LIST)
    .map((r) => ({ id: r.id, name: cleanNecklaceName(r.name), design: null, widthMm: String(NECKLACE_MM.default), making: "crafting" as const, note: "", ...readNecklaceEdit(r), orderId: null }));
}

/** The parts of a change that make sense; the rest is dropped, never guessed. */
export function readNecklaceEdit(value: unknown): NecklaceEdit {
  const v = (value ?? {}) as Record<string, unknown>;
  const edit: NecklaceEdit = {};
  if (v.design === null || (Number.isInteger(v.design) && Number(v.design) > 0)) edit.design = v.design as number | null;
  const width = Number(v.widthMm);
  if (width > 0 && Number.isFinite(width)) edit.widthMm = formatMm(Math.min(NECKLACE_MM.max, Math.max(NECKLACE_MM.min, width)));
  if (typeof v.making === "string" && Object.hasOwn(NECKLACE_MAKING, v.making)) edit.making = v.making as NecklaceMaking;
  if (typeof v.note === "string") edit.note = v.note.slice(0, MAX_NECKLACE_LIST_NOTE);
  if (v.orderId === null || (typeof v.orderId === "string" && /^[\w-]{8,40}$/.test(v.orderId))) edit.orderId = v.orderId;
  return edit;
}

/** The later change wins, field by field. */
export function mergeEdits(first: NecklaceEdits, later: NecklaceEdits): NecklaceEdits {
  const all = { ...first };
  for (const [id, edit] of Object.entries(later)) all[id] = { ...all[id], ...edit };
  return all;
}

/** The shop's list as this screen should show it: what was typed here and is not saved yet stays. */
export function withEdits(lists: NecklaceLists, edits: NecklaceEdits): NecklaceLists {
  return { ...lists, rows: lists.rows.map((r) => (edits[r.id] ? { ...r, ...edits[r.id] } : r)) };
}

export type SheetEntry = {
  /** The client's place in the list on screen. */
  position: number;
  name: string;
  design: NecklaceDesign;
  making: NecklaceMaking;
  widthMm: number;
  note: string;
  orderNumber?: string;
};

export type SheetCell = {
  title: string;
  lines: string[];
  note: string;
  path: string;
  /** The words start here; the necklace stands below them. */
  x: number;
  y: number;
  width: number;
  art: { y: number; width: number; height: number; scale: number; viewBox: string };
};

export const LIST_SHEET = { width: 210, height: 297, left: 10, inner: 190, headY: 12, top: 18, bottom: 278, rulerY: 283, line: 3.8 };
/** Four in a row at the usual 40 mm. */
const CELL = { minWidth: 44.5, gapX: 4, gapY: 5, afterWords: 1.5 };

function measure(entry: SheetEntry) {
  const design = designFor(entry.design, entry.making);
  const artWidth = necklaceWidthMm(design, "width", entry.widthMm);
  const artHeight = necklaceHeightMm(design, artWidth);
  const parts = entry.making === "crafting" && design.parts > 1 ? `, ${design.parts} parts to join` : "";
  const lines = [`Design ${design.number}, ${formatMm(artWidth)} x ${formatMm(artHeight)} mm`, `${NECKLACE_MAKING[entry.making].label}${parts}`, ...(entry.orderNumber ? [entry.orderNumber] : [])];
  const words = LIST_SHEET.line * (1 + lines.length + (entry.note ? 2 : 0)) + CELL.afterWords;
  return {
    cell: { title: `${entry.position}. ${entry.name}`, lines, note: entry.note, path: design.path, width: Math.max(CELL.minWidth, artWidth) },
    art: { width: artWidth, height: artHeight, scale: artWidth / design.width, viewBox: `0 0 ${design.width} ${design.height}` },
    words,
    height: words + artHeight,
  };
}

/** Left to right, row by row, in the order given. */
function flow(measured: ReturnType<typeof measure>[]): SheetCell[][] {
  const pages: SheetCell[][] = [[]];
  let x = 0;
  let y = LIST_SHEET.top;
  let rowHeight = 0;
  let row: SheetCell[] = [];
  for (const { cell, art, words, height } of measured) {
    if (row.length > 0 && x + cell.width > LIST_SHEET.inner) {
      y += rowHeight + CELL.gapY;
      x = 0;
      rowHeight = 0;
      row = [];
    }
    // One necklace always fits on a page of its own, whatever its size.
    if (y + height > LIST_SHEET.bottom) {
      pages.push([]);
      y = LIST_SHEET.top;
      x = 0;
      rowHeight = 0;
      row = [];
    }
    const placed = { ...cell, x: LIST_SHEET.left + x, y, art: { ...art, y: y + words } };
    pages[pages.length - 1].push(placed);
    row.push(placed);
    x += cell.width + CELL.gapX;
    rowHeight = Math.max(rowHeight, height);
  }
  return pages;
}

/** In the clients' own order, unless putting the same heights together saves a page. */
export function necklaceListPages(entries: SheetEntry[]): SheetCell[][] {
  if (entries.length === 0) return [];
  const measured = entries.map(measure);
  const inOrder = flow(measured);
  if (inOrder.length === 1) return inOrder;
  const packed = flow([...measured].sort((a, b) => b.height - a.height));
  return packed.length < inOrder.length ? packed : inOrder;
}

const escapeXml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The editable file: only the outlines, each a named object at its real size and place. Pages stand below each other. */
export function necklaceListSvg(pages: SheetCell[][]): string {
  const height = LIST_SHEET.height * pages.length;
  const shapes = pages.flatMap((page, i) =>
    page.map(
      ({ title, lines, path, x, art }) =>
        `<path transform="translate(${x} ${(art.y + i * LIST_SHEET.height).toFixed(3)}) scale(${art.scale})" ` +
        `d="${path}" fill="#000" fill-rule="evenodd"><title>${escapeXml(`${title}, ${lines[0]}`)}</title></path>`,
    ),
  );
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${LIST_SHEET.width}mm" height="${height}mm" ` +
    `viewBox="0 0 ${LIST_SHEET.width} ${height}">\n${shapes.join("\n")}\n</svg>\n`
  );
}

/** Names pasted one per line, with or without "1." or "2)" in front, as people send them. */
export function namesFromText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+\s*[.)\]:-]?\s*|[-*\u2022]\s*)/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
