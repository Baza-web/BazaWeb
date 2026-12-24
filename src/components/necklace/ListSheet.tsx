import type { CSSProperties } from "react";
import { MEASURE_CHECK } from "@/lib/nameNecklace";
import { LIST_SHEET, type SheetCell } from "@/lib/necklaceSheet";
import { LIST_TYPE, listHeading } from "./necklacePictures";

/** Many customers' necklaces printed directly on A4: the same pages as the PDF (listPdf). */
export function ListSheet({ pages, businessName, printedOn }: { pages: SheetCell[][]; businessName: string; printedOn: string }) {
  const { width, left, inner, headY, rulerY, line } = LIST_SHEET;
  // One millimetre short of A4, or some browsers add an empty page.
  const height = LIST_SHEET.height - 1;
  const box = (x: number, y: number, w: number, more: CSSProperties = {}): CSSProperties => ({
    position: "absolute", left: `${x}mm`, top: `${y}mm`, width: `${w}mm`, lineHeight: `${line}mm`, ...more,
  });
  const oneLine: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden" };
  return (
    <>
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      {pages.map((cells, i) => (
        <div key={i} className="label-print-page" style={{ position: "relative", width: `${width}mm`, height: `${height}mm`, color: "#000" }}>
          <p style={box(left, headY - 3.5, 110, { ...oneLine, fontSize: "11pt", fontWeight: 700, lineHeight: "5mm" })}>{businessName}</p>
          <p style={box(left + inner - 75, headY - 3.5, 75, { ...oneLine, fontSize: "9pt", lineHeight: "5mm", textAlign: "right" })}>{listHeading({ pages, printedOn }, i)}</p>
          <div style={box(left, headY + 2, inner, { borderTop: "0.3mm solid #000" })} />
          {cells.map((cell) => (
            <div key={cell.title} data-necklace>
              <div style={box(cell.x, cell.y, cell.width, { fontSize: `${LIST_TYPE.body}pt` })}>
                <p style={{ ...oneLine, fontSize: `${LIST_TYPE.title(cell.title)}pt`, fontWeight: 700 }}>{cell.title}</p>
                {cell.lines.map((text) => (
                  <p key={text} style={oneLine}>{text}</p>
                ))}
                {cell.note && <p style={{ maxHeight: `${line * 2}mm`, overflow: "hidden", overflowWrap: "anywhere" }}>{cell.note}</p>}
              </div>
              <svg viewBox={cell.art.viewBox} style={{ position: "absolute", left: `${cell.x}mm`, top: `${cell.art.y}mm`, width: `${cell.art.width}mm`, height: `${cell.art.height}mm` }} aria-hidden="true">
                <path d={cell.path} fillRule="evenodd" fill="#000" />
              </svg>
            </div>
          ))}
          <div data-ruler style={box(left, rulerY, 50, { height: "2.5mm", border: "solid #000", borderWidth: "0 0.3mm 0.3mm" })} />
          <p style={box(left + 54, rulerY - 0.5, inner - 54, { ...oneLine, fontSize: "9pt" })}>{MEASURE_CHECK}</p>
        </div>
      ))}
    </>
  );
}
