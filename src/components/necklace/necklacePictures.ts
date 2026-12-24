import { MEASURE_CHECK, necklaceHeightMm, workshopText, type NecklaceDesign, type NecklaceMaking } from "@/lib/nameNecklace";
import { LIST_SHEET, type SheetCell } from "@/lib/necklaceSheet";

/** The files that are downloaded or shared, drawn in the browser from the same outlines the page shows. */
const INK = "#1c1917";
const MUTED = "#57534e";
const LINE = "#e7e5e4";

/** The A4 workshop sheet, in mm. The printed page and the PDF both follow it. */
export const SHEET = { width: 210, height: 297, left: 20, inner: 170, noteLine: 5.5, rulerY: 275 };

/** Where things go below the heading, and whether a second, larger view is still useful and fits. */
export function sheetLayout(design: NecklaceDesign, widthMm: number) {
  const realY = 75;
  const realEnd = realY + necklaceHeightMm(design, widthMm);
  if (realEnd > realY + 60) return { realY, large: null, noteY: realEnd + 12 };
  const width = Math.min(SHEET.inner, (70 * design.width) / design.height);
  const y = realEnd + 16;
  return { realY, large: { y, width }, noteY: y + (width * design.height) / design.width + 12 };
}

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw pictures.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  return [canvas, ctx];
}

function drawInside(ctx: CanvasRenderingContext2D, design: NecklaceDesign, box: { x: number; y: number; w: number; h: number }) {
  const scale = Math.min(box.w / design.width, box.h / design.height);
  ctx.save();
  ctx.translate(box.x + (box.w - design.width * scale) / 2, box.y + (box.h - design.height * scale) / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = INK;
  ctx.fill(new Path2D(design.path), "evenodd");
  ctx.restore();
}

/** Writes one line, made smaller when it would not fit. */
function writeLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, size: number, weight: number) {
  const family = getComputedStyle(document.body).fontFamily;
  ctx.font = `${weight} ${size}px ${family}`;
  const width = ctx.measureText(text).width;
  if (width > maxWidth) ctx.font = `${weight} ${Math.floor((size * maxWidth) / width)}px ${family}`;
  ctx.fillText(text, x, y);
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/png"),
  );
}

const BOARD = { width: 1440, columns: 2, cellHeight: 350, top: 220, bottom: 130 };

/** Known before it is drawn, so the page can keep the space free. */
export const clientPictureSize = (designs: number) => ({
  width: BOARD.width,
  height: BOARD.top + Math.ceil(designs / BOARD.columns) * BOARD.cellHeight + BOARD.bottom,
});

/** The picture for the client: every design with a big number to answer with. */
export async function clientPicture(designs: NecklaceDesign[], name: string, businessName: string): Promise<Blob> {
  await document.fonts.ready;
  const { columns, cellHeight, top } = BOARD;
  const { width, height } = clientPictureSize(designs.length);
  const cellWidth = width / columns;
  const [canvas, ctx] = newCanvas(width, height);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = INK;
  writeLine(ctx, businessName, width / 2, 88, width - 120, 50, 600);
  ctx.fillStyle = MUTED;
  writeLine(ctx, `Name necklace designs for ${name}`, width / 2, 146, width - 120, 32, 400);

  designs.forEach((design, i) => {
    const x = (i % columns) * cellWidth;
    const y = top + Math.floor(i / columns) * cellHeight;
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 16, y + 8, cellWidth - 32, cellHeight - 16);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x + 70, y + 62, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    writeLine(ctx, String(design.number), x + 70, y + 75, 66, 38, 700);
    drawInside(ctx, design, { x: x + 118, y: y + 44, w: cellWidth - 164, h: cellHeight - 88 });
  });

  ctx.fillStyle = INK;
  writeLine(ctx, "Tell us the number of the design you like.", width / 2, canvas.height - 48, width - 120, 34, 600);
  return toPng(canvas);
}

/** One design by itself on white. */
export async function designPicture(design: NecklaceDesign): Promise<Blob> {
  const width = 1600;
  const margin = 120;
  const height = Math.round(((width - margin * 2) * design.height) / design.width) + margin * 2;
  const [canvas, ctx] = newCanvas(width, height);
  drawInside(ctx, design, { x: margin, y: margin, w: width - margin * 2, h: height - margin * 2 });
  return toPng(canvas);
}

/**
 * The printable file: one A4 page with the necklace at its exact size. The
 * necklace itself is drawn as outlines, so it stays sharp at any zoom. The
 * words are a picture made by the browser: that way a name or note in any
 * alphabet comes out right without carrying fonts for all of them.
 */
export async function workshopPdf(sheet: {
  design: NecklaceDesign;
  making: NecklaceMaking;
  name: string;
  widthMm: number;
  note: string;
  businessName: string;
  printedOn: string;
}): Promise<Blob> {
  const { design, widthMm } = sheet;
  const { PDFDocument, rgb } = await import("pdf-lib");
  await document.fonts.ready;
  const { width: pageW, height: pageH, left, inner, rulerY } = SHEET;
  const layout = sheetLayout(design, widthMm);
  const dots = 8; // per mm, about 200 dpi
  const [canvas, ctx] = newCanvas(pageW * dots, pageH * dots);
  const text = workshopText(design, sheet.making, widthMm);
  const pt = (size: number) => (size / 72) * 25.4 * dots;
  const write = (line: string, y: number, size: number, weight = 400, maxWidth = inner) =>
    writeLine(ctx, line, left * dots, y * dots, maxWidth * dots, pt(size), weight);
  const rule = (x: number, y: number, w: number, h: number) => ctx.fillRect(x * dots, y * dots, w * dots, h * dots);

  ctx.fillStyle = "#000000";
  write(sheet.businessName, 21, 11, 700, 115);
  ctx.textAlign = "right";
  writeLine(ctx, sheet.printedOn, (left + inner) * dots, 21 * dots, 50 * dots, pt(11), 400);
  ctx.textAlign = "left";
  rule(left, 24, inner, 0.3);
  write(`Name necklace: ${sheet.name}`, 38, 20, 600);
  write(text.size, 46, 13);
  write(text.making, 53, 13, 600);
  if (text.parts) write(text.parts, 60, 11);
  write("Real size", 71, 11, 600);

  const art = [{ y: layout.realY, width: widthMm }];
  if (layout.large) {
    write("Large, to see the detail", layout.large.y - 4, 11, 600);
    art.push(layout.large);
  }
  if (sheet.note) {
    let y = layout.noteY;
    write("Note", y, 11, 600);
    ctx.font = `400 ${pt(11)}px ${getComputedStyle(document.body).fontFamily}`;
    let line = "";
    y += 6;
    for (const word of sheet.note.split(/(\s+)/)) {
      const tooLong = ctx.measureText(line + word).width > inner * dots;
      if (word.includes("\n") || (tooLong && line.trim())) {
        write(line.trim(), y, 11);
        y += SHEET.noteLine;
        line = word.trimStart();
      } else line += word;
    }
    write(line.trim(), y, 11);
  }
  rule(left, rulerY, 0.3, 2.5);
  rule(left + 49.7, rulerY, 0.3, 2.5);
  rule(left, rulerY + 2.2, 50, 0.3);
  write(text.check, rulerY + 7, 9);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Name necklace ${sheet.name}, design ${design.number}`);
  const mm = 72 / 25.4;
  const page = pdf.addPage([pageW * mm, pageH * mm]);
  const words = await pdf.embedPng(await (await toPng(canvas)).arrayBuffer());
  page.drawImage(words, { x: 0, y: 0, width: pageW * mm, height: pageH * mm });
  for (const { y: top, width } of art) {
    page.drawSvgPath(design.path, { x: left * mm, y: (pageH - top) * mm, scale: (width * mm) / design.width, color: rgb(0, 0, 0) });
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
}

/** Letters on the sheet for many customers, in points. A long name is written smaller, so it stays beside its neighbour. */
export const LIST_TYPE = { title: (text: string) => (text.length > 18 ? 8 : 10), body: 7.5 };

/** The printable file for many customers: the same A4 pages as ListSheet, made the same way as workshopPdf. */
export async function listPdf(sheet: { pages: SheetCell[][]; businessName: string; printedOn: string }): Promise<Blob> {
  const { PDFDocument, rgb } = await import("pdf-lib");
  await document.fonts.ready;
  const { width: pageW, height: pageH, left, inner, headY, rulerY, line } = LIST_SHEET;
  const dots = 8;
  const mm = 72 / 25.4;
  const pt = (size: number) => (size / 72) * 25.4 * dots;
  const pdf = await PDFDocument.create();
  pdf.setTitle("Name necklaces");

  for (const [i, cells] of sheet.pages.entries()) {
    const [canvas, ctx] = newCanvas(pageW * dots, pageH * dots);
    const write = (text: string, x: number, y: number, maxWidth: number, size: number, weight = 400) =>
      writeLine(ctx, text, x * dots, y * dots, maxWidth * dots, pt(size), weight);
    const rule = (x: number, y: number, w: number, h: number) => ctx.fillRect(x * dots, y * dots, w * dots, h * dots);
    ctx.fillStyle = "#000000";
    write(sheet.businessName, left, headY, 110, 11, 700);
    ctx.textAlign = "right";
    write(listHeading(sheet, i), left + inner, headY, 75, 9);
    ctx.textAlign = "left";
    rule(left, headY + 2, inner, 0.3);

    for (const cell of cells) {
      const baseline = (row: number) => cell.y + line * (row + 1) - 1;
      write(cell.title, cell.x, baseline(0), cell.width, LIST_TYPE.title(cell.title), 700);
      cell.lines.forEach((text, row) => write(text, cell.x, baseline(row + 1), cell.width, LIST_TYPE.body));
      // Two lines at most; the second takes what is left.
      ctx.font = `400 ${pt(LIST_TYPE.body)}px ${getComputedStyle(document.body).fontFamily}`;
      const words = cell.note.split(/\s+/).filter(Boolean);
      let fits = 1;
      while (fits < words.length && ctx.measureText(words.slice(0, fits + 1).join(" ")).width <= cell.width * dots) fits++;
      write(words.slice(0, fits).join(" "), cell.x, baseline(cell.lines.length + 1), cell.width, LIST_TYPE.body);
      write(words.slice(fits).join(" "), cell.x, baseline(cell.lines.length + 2), cell.width, LIST_TYPE.body);
    }
    rule(left, rulerY, 0.3, 2.5);
    rule(left + 49.7, rulerY, 0.3, 2.5);
    rule(left, rulerY + 2.2, 50, 0.3);
    write(MEASURE_CHECK, left + 54, rulerY + 2.5, inner - 54, 9);

    const page = pdf.addPage([pageW * mm, pageH * mm]);
    const text = await pdf.embedPng(await (await toPng(canvas)).arrayBuffer());
    page.drawImage(text, { x: 0, y: 0, width: pageW * mm, height: pageH * mm });
    for (const { path, x, art } of cells) page.drawSvgPath(path, { x: x * mm, y: (pageH - art.y) * mm, scale: art.scale * mm, color: rgb(0, 0, 0) });
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
}

export function listHeading(sheet: { pages: SheetCell[][]; printedOn: string }, page: number) {
  const count = sheet.pages.flat().length;
  const which = sheet.pages.length > 1 ? `, page ${page + 1} of ${sheet.pages.length}` : "";
  return `${count} name ${count === 1 ? "necklace" : "necklaces"}, ${sheet.printedOn}${which}`;
}

export const NOT_SHARED = "This phone cannot share that kind of file directly. It is downloaded, so attach it in WhatsApp as a document.";

/** Saves the file, or hands it to the phone's own share window (WhatsApp, e-mail and so on). False when it had to be saved instead. */
export async function deliverFile(blob: Blob, fileName: string, how: "download" | "share"): Promise<boolean> {
  const file = new File([blob], fileName, { type: blob.type });
  if (how === "share" && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return true;
  }
  saveFile(blob, fileName);
  return how === "download";
}

/** Whether this browser can hand a picture to another app. */
export function sharesFiles(): boolean {
  try {
    return Boolean(navigator.canShare?.({ files: [new File([], "a.png", { type: "image/png" })] }));
  } catch {
    return false;
  }
}

export function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
