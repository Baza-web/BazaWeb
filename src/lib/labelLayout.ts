import { z } from "zod";

/**
 * Pure geometry for inventory labels — no React, no DOM, no database — so the
 * on-screen preview, the print job and the server-side validation all compute
 * the same numbers from the same inputs. Everything is in millimetres except
 * font sizes, which are in points (1 pt = 1/72 in), because those are the
 * units printed on a label roll's box and in every printer driver.
 */

export const MM_PER_PT = 25.4 / 72;
export const LINE_HEIGHT = 1.15;
/** Clear space kept between the QR and the text beside/below it. */
export const QR_TEXT_GAP_MM = 1;
/** Below this, text is not realistically legible on a 203 dpi label printer. */
export const MIN_FONT_PT = 3.5;
/** A long line may shrink to this fraction of the label's font size before it is cut with "…". */
export const MIN_LINE_SCALE = 0.7;

/** Scannability thresholds — see scannability() below. */
export const MIN_MODULE_MM = 0.3;
export const MIN_QR_MM = 9;

export type LabelLayoutKind = "QR_LEFT" | "QR_TOP";

export type LabelSpec = {
  widthMm: number;
  heightMm: number;
  layout: LabelLayoutKind;
  qrSizeMm: number;
  paddingMm: number;
  fontSizePt: number;
  showBusinessName: boolean;
  showItemName: boolean;
  showSku: boolean;
  showGemstoneType: boolean;
  /** Colour, origin and treatment on one line. */
  showGemDetails: boolean;
  showCaratWeight: boolean;
  showMetal: boolean;
  showPrice: boolean;
  twoPanel: boolean;
  panelWidthMm: number | null;
  panelGapMm: number | null;
};

export type LabelTemplateData = LabelSpec & { id: string; name: string };

const mm = (min: number, max: number) => z.coerce.number().finite().min(min).max(max);

/**
 * Bounds are deliberately generous (a 5 mm strip up to a full A4 page) —
 * the Owner types whatever their label stock measures — but finite, so a
 * typo can't produce a 5-metre "label" that hangs the browser's layout.
 */
export const labelSpecSchema = z
  .object({
    widthMm: mm(8, 300),
    heightMm: mm(5, 300),
    layout: z.enum(["QR_LEFT", "QR_TOP"]),
    qrSizeMm: mm(4, 150),
    paddingMm: mm(0, 20),
    fontSizePt: mm(3, 36),
    showBusinessName: z.boolean(),
    showItemName: z.boolean(),
    showSku: z.boolean(),
    showGemstoneType: z.boolean(),
    showGemDetails: z.boolean().default(false),
    showCaratWeight: z.boolean(),
    showMetal: z.boolean(),
    showPrice: z.boolean(),
    twoPanel: z.boolean(),
    panelWidthMm: mm(5, 150).nullable(),
    panelGapMm: mm(0, 200).nullable(),
  })
  .superRefine((spec, ctx) => {
    if (!spec.twoPanel) return;
    if (spec.panelWidthMm === null || spec.panelGapMm === null) {
      ctx.addIssue({ code: "custom", message: "A two-panel tag needs a panel width and a gap." });
      return;
    }
    if (spec.panelWidthMm * 2 + spec.panelGapMm > spec.widthMm + 1e-6) {
      ctx.addIssue({
        code: "custom",
        message: `Two ${spec.panelWidthMm} mm panels plus a ${spec.panelGapMm} mm gap are wider than the ${spec.widthMm} mm tag.`,
      });
    }
  });

export const labelTemplateNameSchema = z.string().trim().min(1, "Give the template a name.").max(60);

/**
 * Shipped once per business (see getLabelTemplates in src/lib/itemQr.ts) as
 * ordinary, editable rows — they are a starting point for the Owner's real
 * label stock, not fixed presets.
 */
export const STARTER_TEMPLATES: (LabelSpec & { name: string })[] = [
  {
    name: "Gem sticker 30 × 15 mm",
    widthMm: 30,
    heightMm: 15,
    layout: "QR_LEFT",
    qrSizeMm: 12,
    paddingMm: 1,
    fontSizePt: 6,
    showBusinessName: false,
    showItemName: true,
    showSku: true,
    showGemstoneType: true,
    showGemDetails: false,
    showCaratWeight: true,
    showMetal: false,
    showPrice: false,
    twoPanel: false,
    panelWidthMm: null,
    panelGapMm: null,
  },
  {
    name: "Small gem sticker 22 × 12 mm",
    widthMm: 22,
    heightMm: 12,
    layout: "QR_LEFT",
    qrSizeMm: 10,
    paddingMm: 1,
    fontSizePt: 5,
    showBusinessName: false,
    showItemName: false,
    showSku: true,
    showGemstoneType: true,
    showGemDetails: false,
    showCaratWeight: true,
    showMetal: false,
    showPrice: false,
    twoPanel: false,
    panelWidthMm: null,
    panelGapMm: null,
  },
  {
    name: "Jewellery tag (two-panel) 60 × 12 mm",
    widthMm: 60,
    heightMm: 12,
    layout: "QR_LEFT",
    qrSizeMm: 10,
    paddingMm: 1,
    fontSizePt: 5.5,
    showBusinessName: false,
    showItemName: true,
    showSku: true,
    showGemstoneType: false,
    showGemDetails: false,
    showCaratWeight: false,
    showMetal: true,
    showPrice: false,
    twoPanel: true,
    panelWidthMm: 22,
    panelGapMm: 16,
  },
];

/** What one label prints — already display-formatted and already filtered to what the viewer may see. */
export type LabelItem = {
  sku: string;
  name: string;
  gemstoneType: string | null;
  caratText: string | null;
  gemDetails: string | null;
  metalText: string | null;
  /** Null when the item has no price to show OR the viewer's role may not see selling prices. */
  priceText: string | null;
  /** The exact URL encoded in the QR (shown to staff, never printed as text). */
  url: string;
  qr: { modules: number; path: string };
};

export type LabelLine = { key: string; text: string; bold: boolean };

export function labelLines(spec: LabelSpec, item: LabelItem, businessName: string): LabelLine[] {
  const lines: LabelLine[] = [];
  if (spec.showBusinessName && businessName) lines.push({ key: "business", text: businessName, bold: false });
  if (spec.showItemName && item.name) lines.push({ key: "name", text: item.name, bold: true });
  // Weight first ("3.4 ct Ceylon Blue Sapphire"): if the line is too long for
  // a small sticker it is the END that gets cut, and the carat weight is the
  // one thing on a gem label that must never be the part that disappears.
  const gem = [spec.showCaratWeight ? item.caratText : null, spec.showGemstoneType ? item.gemstoneType : null]
    .filter(Boolean)
    .join(" ");
  if (gem) lines.push({ key: "gem", text: gem, bold: !spec.showItemName });
  if (spec.showGemDetails && item.gemDetails) lines.push({ key: "details", text: item.gemDetails, bold: false });
  if (spec.showMetal && item.metalText) lines.push({ key: "metal", text: item.metalText, bold: false });
  if (spec.showSku && item.sku) lines.push({ key: "sku", text: item.sku, bold: false });
  if (spec.showPrice && item.priceText) lines.push({ key: "price", text: item.priceText, bold: true });
  return lines;
}

export type Box = { x: number; y: number; w: number; h: number };

export type LabelGeometry = {
  /** Where the QR symbol prints (dark edge to dark edge) and how big it really is after fitting. */
  qr: Box;
  /** Where text may print. w/h can be <= 0 when the QR leaves no room. */
  text: Box;
  textAlign: "left" | "center";
  /** Non-printing zones of a two-panel tag (the neck/fold and any tail) — drawn hatched on screen only. */
  blank: Box[];
};

const clampPositive = (n: number) => (n > 0 ? n : 0);

export function labelGeometry(spec: LabelSpec): LabelGeometry {
  const { widthMm: W, heightMm: H, paddingMm: p } = spec;

  if (spec.twoPanel && spec.panelWidthMm !== null && spec.panelGapMm !== null) {
    const pw = Math.min(spec.panelWidthMm, W);
    const gap = Math.min(spec.panelGapMm, clampPositive(W - pw));
    const secondX = pw + gap;
    const secondW = Math.min(pw, clampPositive(W - secondX));
    const qrSize = clampPositive(Math.min(spec.qrSizeMm, pw - 2 * p, H - 2 * p));
    const blank: Box[] = [];
    if (gap > 0) blank.push({ x: pw, y: 0, w: gap, h: H });
    const tail = W - secondX - secondW;
    if (tail > 0.01) blank.push({ x: secondX + secondW, y: 0, w: tail, h: H });
    return {
      qr: { x: (pw - qrSize) / 2, y: (H - qrSize) / 2, w: qrSize, h: qrSize },
      text: { x: secondX + p, y: p, w: secondW - 2 * p, h: H - 2 * p },
      textAlign: "left",
      blank,
    };
  }

  if (spec.layout === "QR_TOP") {
    const qrSize = clampPositive(Math.min(spec.qrSizeMm, W - 2 * p, H - 2 * p));
    const textY = p + qrSize + QR_TEXT_GAP_MM;
    return {
      qr: { x: (W - qrSize) / 2, y: p, w: qrSize, h: qrSize },
      text: { x: p, y: textY, w: W - 2 * p, h: H - p - textY },
      textAlign: "center",
      blank: [],
    };
  }

  const qrSize = clampPositive(Math.min(spec.qrSizeMm, H - 2 * p, W - 2 * p));
  const textX = p + qrSize + QR_TEXT_GAP_MM;
  return {
    qr: { x: p, y: (H - qrSize) / 2, w: qrSize, h: qrSize },
    text: { x: textX, y: p, w: W - p - textX, h: H - 2 * p },
    textAlign: "left",
    blank: [],
  };
}

/** Print-head resolutions a label printer is likely to have. */
export const PRINTER_DPI_OPTIONS = [203, 300, 600] as const;
export type PrinterDpi = (typeof PRINTER_DPI_OPTIONS)[number];

/**
 * A printer can only lay down whole dots. A QR whose squares are, say, 2.76
 * dots wide comes out with some squares 2 dots and some 3, which is what
 * makes a small code hard to scan on a 203 dpi thermal printer. Given the
 * printer's resolution this shrinks the QR — never enlarges it — to the
 * nearest size where every square is a whole number of dots, and puts its
 * corner on the dot grid (measured from the label's top-left). The text box
 * is untouched, so this never moves anything else on the label.
 */
export function snapQrToPrinterDots(box: Box, modules: number, dpi: PrinterDpi | null): Box {
  if (!dpi || modules <= 0 || box.w <= 0) return box;
  const dotMm = 25.4 / dpi;
  const dotsPerModule = Math.floor((box.w + 1e-6) / (modules * dotMm));
  if (dotsPerModule < 1) return box;
  const size = dotsPerModule * modules * dotMm;
  const onGrid = (mm: number) => Math.round(mm / dotMm) * dotMm;
  return { x: onGrid(box.x + (box.w - size) / 2), y: onGrid(box.y + (box.h - size) / 2), w: size, h: size };
}

/**
 * The font size every line of this label is set in: the requested size,
 * reduced just enough that `lineCount` lines fit the text box's height.
 * Deterministic arithmetic (not DOM measurement) so preview and print agree.
 */
export function fittedFontPt(spec: LabelSpec, textBoxHeightMm: number, lineCount: number): number {
  if (lineCount === 0 || textBoxHeightMm <= 0) return spec.fontSizePt;
  const maxPt = textBoxHeightMm / (lineCount * LINE_HEIGHT * MM_PER_PT);
  return Math.min(spec.fontSizePt, Math.floor(maxPt * 20) / 20);
}

export type Scannability = {
  moduleMm: number;
  /** Smallest QR size (mm, rounded up to 0.5) that clears both thresholds for this symbol. */
  minQrMm: number;
  ok: boolean;
};

/**
 * A QR is a grid of `modules` × `modules` squares; what a phone camera has
 * to resolve is one square. Below ~0.3 mm per square (or ~9 mm overall)
 * small thermal printers and phone cameras stop being reliable, whatever
 * the label looks like on screen.
 */
export function scannability(qrSizeMm: number, modules: number): Scannability {
  const moduleMm = modules > 0 ? qrSizeMm / modules : 0;
  const minQrMm = Math.ceil(Math.max(MIN_QR_MM, MIN_MODULE_MM * modules) * 2) / 2;
  return { moduleMm, minQrMm, ok: moduleMm >= MIN_MODULE_MM - 1e-9 && qrSizeMm >= MIN_QR_MM - 1e-9 };
}

// --- Output: one label per page (roll printers) or an A4 sticker sheet ---

export const A4 = { widthMm: 210, heightMm: 297 };

export type SheetSpec = {
  columns: number;
  rows: number;
  marginTopMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  /** 1-based cell to start at on the first sheet, for a partly used sheet. */
  startAt: number;
};

export const DEFAULT_SHEET: SheetSpec = {
  columns: 5,
  rows: 13,
  marginTopMm: 10,
  marginLeftMm: 10,
  gapXMm: 2,
  gapYMm: 2,
  startAt: 1,
};

export const sheetSpecSchema = z.object({
  columns: z.coerce.number().int().min(1).max(30),
  rows: z.coerce.number().int().min(1).max(60),
  marginTopMm: mm(0, 100),
  marginLeftMm: mm(0, 100),
  gapXMm: mm(0, 50),
  gapYMm: mm(0, 50),
  startAt: z.coerce.number().int().min(1),
});

/** Null when the grid fits on A4; otherwise a sentence saying by how much it doesn't. */
export function sheetOverflow(spec: LabelSpec, sheet: SheetSpec): string | null {
  const usedW = sheet.marginLeftMm + sheet.columns * spec.widthMm + (sheet.columns - 1) * sheet.gapXMm;
  const usedH = sheet.marginTopMm + sheet.rows * spec.heightMm + (sheet.rows - 1) * sheet.gapYMm;
  const problems: string[] = [];
  if (usedW > A4.widthMm + 0.01) problems.push(`${sheet.columns} columns need ${round1(usedW)} mm but A4 is 210 mm wide`);
  if (usedH > A4.heightMm + 0.01) problems.push(`${sheet.rows} rows need ${round1(usedH)} mm but A4 is 297 mm tall`);
  return problems.length ? `${problems.join("; ")}. Labels past the edge will be cut off.` : null;
}

/** Splits a flat list of labels into sheets of rows×columns cells, leaving the first `startAt - 1` cells of sheet 1 empty. */
export function paginateSheet<T>(labels: T[], sheet: SheetSpec): (T | null)[][] {
  const perSheet = sheet.columns * sheet.rows;
  const skip = Math.min(Math.max(sheet.startAt - 1, 0), perSheet - 1);
  const cells: (T | null)[] = [...Array<null>(skip).fill(null), ...labels];
  const pages: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += perSheet) pages.push(cells.slice(i, i + perSheet));
  return pages;
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}
