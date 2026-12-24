import type { CSSProperties } from "react";
import { workshopText, type NecklaceDesign, type NecklaceMaking } from "@/lib/nameNecklace";
import { SHEET, sheetLayout } from "./necklacePictures";

/** What the workshop gets on A4 when it is printed directly: the same page, line for line, as the PDF (workshopPdf). */
export function WorkshopSheet({
  design,
  making,
  name,
  widthMm,
  note,
  businessName,
  printedOn,
}: {
  design: NecklaceDesign;
  making: NecklaceMaking;
  name: string;
  widthMm: number;
  note: string;
  businessName: string;
  printedOn: string;
}) {
  const text = workshopText(design, making, widthMm);
  const layout = sheetLayout(design, widthMm);
  // One millimetre short of A4, or some browsers add an empty second page.
  const pageHeight = SHEET.height - 1;
  /** A line of text standing `y` mm from the top of the page (the font leaves 0.14em below the letters). */
  const at = (y: number, size: number, weight = 400, more: CSSProperties = {}): CSSProperties => ({
    position: "absolute",
    left: `${SHEET.left}mm`,
    width: `${SHEET.inner}mm`,
    bottom: `calc(${pageHeight - y}mm - 0.14em)`,
    fontSize: `${size}pt`,
    fontWeight: weight,
    lineHeight: 1,
    whiteSpace: "nowrap",
    ...more,
  });
  const art = (y: number, width: number) => (
    <svg
      viewBox={`0 0 ${design.width} ${design.height}`}
      style={{ position: "absolute", left: `${SHEET.left}mm`, top: `${y}mm`, width: `${width}mm`, height: `${(width * design.height) / design.width}mm` }}
      aria-hidden="true"
    >
      <path d={design.path} fillRule="evenodd" fill="#000" />
    </svg>
  );
  return (
    <div className="label-print-page" style={{ position: "relative", width: `${SHEET.width}mm`, height: `${pageHeight}mm`, color: "#000" }}>
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      <p style={at(21, 11, 700)}>{businessName}</p>
      <p style={at(21, 11, 400, { textAlign: "right" })}>{printedOn}</p>
      <div style={{ position: "absolute", left: `${SHEET.left}mm`, top: "24mm", width: `${SHEET.inner}mm`, borderTop: "0.3mm solid #000" }} />
      <p style={at(38, 20, 600)}>Name necklace: {name}</p>
      <p style={at(46, 13)}>{text.size}</p>
      <p style={at(53, 13, 600)}>{text.making}</p>
      {text.parts && <p style={at(60, 11)}>{text.parts}</p>}
      <p style={at(71, 11, 600)}>Real size</p>
      <div data-real-size>{art(layout.realY, widthMm)}</div>
      {layout.large && (
        <>
          <p style={at(layout.large.y - 4, 11, 600)}>Large, to see the detail</p>
          {art(layout.large.y, layout.large.width)}
        </>
      )}
      {note && (
        <>
          <p style={at(layout.noteY, 11, 600)}>Note</p>
          <p
            style={{
              position: "absolute", left: `${SHEET.left}mm`, top: `${layout.noteY + 2}mm`, width: `${SHEET.inner}mm`,
              fontSize: "11pt", lineHeight: `${SHEET.noteLine}mm`, whiteSpace: "pre-wrap", overflowWrap: "anywhere",
            }}
          >
            {note}
          </p>
        </>
      )}
      <div
        data-ruler
        style={{ position: "absolute", left: `${SHEET.left}mm`, top: `${SHEET.rulerY}mm`, width: "50mm", height: "2.5mm", border: "solid #000", borderWidth: "0 0.3mm 0.3mm" }}
      />
      <p style={at(SHEET.rulerY + 7, 9)}>{text.check}</p>
    </div>
  );
}
