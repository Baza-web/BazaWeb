"use client";

import {
  LINE_HEIGHT,
  MIN_LINE_SCALE,
  MM_PER_PT,
  fittedFontPt,
  labelGeometry,
  snapQrToPrinterDots,
  type PrinterDpi,
  labelLines,
  type LabelItem,
  type LabelSpec,
  type SheetSpec,
  A4,
} from "@/lib/labelLayout";

/**
 * System sans, not the app's web fonts: it is installed everywhere, hinted
 * for small sizes, and can't be "still loading" at the moment the print
 * dialog opens — which would make the print differ from the preview.
 */
export const LABEL_FONT = "Arial, Helvetica, sans-serif";

const PX_PER_MM = 96 / 25.4;
const PX_PER_PT = 96 / 72;

let measureContext: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

/** Rendered width of `text` at 100 px, cached — widths scale linearly with font size, so one measurement serves every size. */
function widthAt100px(text: string, bold: boolean): number | null {
  if (typeof document === "undefined") return null;
  const key = `${bold ? "b" : "n"}|${text}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) return cached;
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) return null;
  measureContext.font = `${bold ? 700 : 400} 100px ${LABEL_FONT}`;
  const width = measureContext.measureText(text).width;
  widthCache.set(key, width);
  return width;
}

function textWidthMm(text: string, bold: boolean, fontPt: number): number | null {
  const w100 = widthAt100px(text, bold);
  return w100 === null ? null : ((w100 / 100) * fontPt * PX_PER_PT) / PX_PER_MM;
}

/**
 * A line that is too long for the label first shrinks (down to
 * MIN_LINE_SCALE of the label's font size) and only then is cut with "…" by
 * CSS — it can never spill outside its box either way. A pure function of
 * the text and the box, so the preview and the print job agree.
 */
function lineFontPt(text: string, bold: boolean, basePt: number, boxWidthMm: number): number {
  const widthMm = textWidthMm(text, bold, basePt);
  if (widthMm === null || boxWidthMm <= 0) return basePt;
  if (widthMm <= boxWidthMm) return basePt;
  const fitted = basePt * (boxWidthMm / widthMm) * 0.98;
  return Math.max(fitted, basePt * MIN_LINE_SCALE);
}

/**
 * One label, drawn in real millimetres. This exact component is what the
 * preview shows (inside a CSS scale transform) and what the print job
 * prints (unscaled) — there is no second "print version" to drift from it.
 * `guides` adds the screen-only hatching over a two-panel tag's
 * non-printing neck/tail; it is never set in the print job.
 */
export function LabelView({
  spec,
  item,
  businessName,
  guides = false,
  outline = false,
  printerDpi = null,
}: {
  spec: LabelSpec;
  item: LabelItem;
  businessName: string;
  guides?: boolean;
  outline?: boolean;
  /** Set for a known label printer: draws each QR square as whole printer dots. */
  printerDpi?: PrinterDpi | null;
}) {
  const geo = labelGeometry(spec);
  const qrBox = snapQrToPrinterDots(geo.qr, item.qr.modules, printerDpi);
  const lines = labelLines(spec, item, businessName);
  const fontPt = fittedFontPt(spec, geo.text.h, lines.length);
  const hasTextRoom = geo.text.w > 0 && geo.text.h > 0;
  // A long item name wraps onto spare lines (up to 3 in all) when the label
  // has them at full size — better than shrinking "Ceylon Blue Sapphire
  // Pendant" below the SKU under it. Only the name wraps; every other field
  // is one line.
  const lineMm = fontPt * LINE_HEIGHT * MM_PER_PT;
  const spareLines = Math.floor((geo.text.h - lines.length * lineMm) / lineMm + 1e-6);
  const nameLine = lines.find((l) => l.key === "name");
  const nameWidthMm = nameLine ? textWidthMm(nameLine.text, nameLine.bold, fontPt) : null;
  const nameRows = spareLines >= 1 && nameWidthMm !== null && nameWidthMm > geo.text.w ? Math.min(1 + spareLines, 3) : 1;

  return (
    <div
      data-label
      style={{
        position: "relative",
        width: `${spec.widthMm}mm`,
        height: `${spec.heightMm}mm`,
        overflow: "hidden",
        boxSizing: "border-box",
        background: "#fff",
        color: "#000",
        fontFamily: LABEL_FONT,
        outline: outline ? "0.2mm solid #000" : undefined,
        outlineOffset: outline ? "-0.2mm" : undefined,
      }}
    >
      {geo.qr.w > 0 && (
        <svg
          data-label-qr
          viewBox={`0 0 ${item.qr.modules} ${item.qr.modules}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label={`QR code for ${item.sku}`}
          style={{
            position: "absolute",
            left: `${qrBox.x}mm`,
            top: `${qrBox.y}mm`,
            width: `${qrBox.w}mm`,
            height: `${qrBox.h}mm`,
            display: "block",
            // The browser snaps this box to whole CSS pixels and, by default,
            // clips the drawing to it. At most positions that shaves up to a
            // quarter of a millimetre off the code's right or bottom edge.
            overflow: "visible",
          }}
        >
          <path d={item.qr.path} fill="#000" />
        </svg>
      )}

      {hasTextRoom && lines.length > 0 && (
        <div
          data-label-text
          style={{
            position: "absolute",
            left: `${geo.text.x}mm`,
            top: `${geo.text.y}mm`,
            width: `${geo.text.w}mm`,
            height: `${geo.text.h}mm`,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            textAlign: geo.textAlign,
          }}
        >
          {lines.map((line) => {
            const lineHeightPt = fontPt * LINE_HEIGHT;
            if (line.key === "name" && nameRows > 1) {
              return (
                <div
                  key={line.key}
                  style={{
                    fontSize: `${fontPt}pt`,
                    maxHeight: `${lineHeightPt * nameRows}pt`,
                    lineHeight: `${lineHeightPt}pt`,
                    fontWeight: 700,
                    overflow: "hidden",
                    overflowWrap: "anywhere",
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: nameRows,
                    flexShrink: 0,
                  }}
                >
                  {line.text}
                </div>
              );
            }
            return (
              <div
                key={line.key}
                style={{
                  fontSize: `${lineFontPt(line.text, line.bold, fontPt, geo.text.w)}pt`,
                  // Every line keeps the height of the label's font size even
                  // when its own text has been shrunk, so the block's total
                  // height is exactly lines × size × LINE_HEIGHT — the number
                  // fittedFontPt() was solved for.
                  height: `${lineHeightPt}pt`,
                  lineHeight: `${lineHeightPt}pt`,
                  fontWeight: line.bold ? 700 : 400,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  flexShrink: 0,
                }}
              >
                {line.text}
              </div>
            );
          })}
        </div>
      )}

      {guides &&
        geo.blank.map((b, i) => (
          <div
            key={i}
            aria-hidden="true"
            style={{
              position: "absolute",
              left: `${b.x}mm`,
              top: `${b.y}mm`,
              width: `${b.w}mm`,
              height: `${b.h}mm`,
              background: "repeating-linear-gradient(45deg, #e7e5e4 0, #e7e5e4 0.4mm, #fafaf9 0.4mm, #fafaf9 1.2mm)",
            }}
          />
        ))}
    </div>
  );
}

/** One A4 sheet of labels, each cell placed by absolute millimetre coordinates from the sheet's top-left corner. */
export function SheetView({
  spec,
  sheet,
  cells,
  businessName,
  guides = false,
  outline = false,
}: {
  spec: LabelSpec;
  sheet: SheetSpec;
  cells: (LabelItem | null)[];
  businessName: string;
  guides?: boolean;
  outline?: boolean;
}) {
  return (
    <div
      data-label-sheet
      style={{ position: "relative", width: `${A4.widthMm}mm`, height: `${A4.heightMm}mm`, overflow: "hidden", background: "#fff" }}
    >
      {cells.map((item, index) => {
        const col = index % sheet.columns;
        const row = Math.floor(index / sheet.columns);
        const left = sheet.marginLeftMm + col * (spec.widthMm + sheet.gapXMm);
        const top = sheet.marginTopMm + row * (spec.heightMm + sheet.gapYMm);
        return (
          <div key={index} style={{ position: "absolute", left: `${left}mm`, top: `${top}mm` }}>
            {item ? (
              <LabelView spec={spec} item={item} businessName={businessName} guides={guides} outline={outline} />
            ) : (
              guides && (
                <div
                  aria-hidden="true"
                  style={{ width: `${spec.widthMm}mm`, height: `${spec.heightMm}mm`, background: "#f5f5f4" }}
                />
              )
            )}
            {guides && item && (
              <div
                aria-hidden="true"
                style={{ position: "absolute", inset: 0, outline: "1px dashed #a8a29e", outlineOffset: "-1px", pointerEvents: "none" }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
