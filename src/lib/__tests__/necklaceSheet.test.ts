import { test } from "node:test";
import assert from "node:assert/strict";
import { drawNecklaceDesign } from "../nameNecklaceOutlines";
import { LIST_SHEET, mergeEdits, namesFromText, necklaceListPages, necklaceListSvg, readNecklaceEdit, readNecklaceRows, withEdits, type SheetEntry } from "../necklaceSheet";

const NAMES = ["Basith", "Ayesha", "Nimal", "Dilini", "Fathima", "Kasun", "Jo", "Christopher", "Sanduni", "Zara", "Amal", "Ruwan", "Hiruni", "Maya", "Ishara", "Tharindu", "Nadeesha", "Omar", "Priya", "Lakshmi"];
const entry = (name: string, i: number, more: Partial<SheetEntry> = {}): SheetEntry => ({
  position: i + 1, name, design: drawNecklaceDesign(name, (i % 12) + 1)!, making: "crafting", widthMm: 40, note: "", ...more,
});

/** Every necklace with its words is on the paper and none touches another. */
function check(pages: ReturnType<typeof necklaceListPages>) {
  for (const page of pages) {
    const boxes = page.map((c) => ({ title: c.title, l: c.x, r: c.x + c.width, t: c.y, b: c.art.y + c.art.height }));
    for (const [i, a] of boxes.entries()) {
      assert.ok(a.l >= LIST_SHEET.left && a.r <= LIST_SHEET.left + LIST_SHEET.inner + 0.01, a.title);
      assert.ok(a.t >= LIST_SHEET.top && a.b <= LIST_SHEET.bottom, a.title);
      for (const b of boxes.slice(i + 1)) assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${a.title} touches ${b.title}`);
    }
  }
}

test("twenty customers at the usual width fit on one A4 page, in their order, at real size", () => {
  const pages = necklaceListPages(NAMES.map((n, i) => entry(n, i)));
  assert.equal(pages.length, 1);
  check(pages);
  assert.deepEqual(pages[0].map((c) => c.title), NAMES.map((n, i) => `${i + 1}. ${n}`));
  for (const c of pages[0].filter((c) => c.title !== "7. Jo")) assert.equal(c.art.width, 40, c.title);
  assert.match(pages[0][0].lines[0], /^Design 1, 40 x \d+(\.\d)? mm$/);
});

test("bigger ones go on to more pages, nobody is lost, and the largest still fits", () => {
  const entries = NAMES.map((n, i) => entry(n, i, { widthMm: i === 3 ? 150 : 40 + i * 4, note: "18K yellow gold", making: i % 2 ? "engraving" : "crafting", orderNumber: i % 3 ? undefined : "ORD-MJK3X9A2-0F3A9C11" }));
  const pages = necklaceListPages(entries);
  assert.ok(pages.length > 1);
  check(pages);
  assert.equal(new Set(pages.flat().map((c) => c.title)).size, NAMES.length);
  assert.equal(pages.flat().filter((c) => c.lines.includes("ORD-MJK3X9A2-0F3A9C11")).length, 7);
  check(necklaceListPages([entry("Jo", 0, { widthMm: 150, note: "x" })]));
  assert.deepEqual(necklaceListPages([]), []);
});

test("the cutting file holds every outline at its size, with names made safe", () => {
  const pages = necklaceListPages([entry("Basith", 0), { ...entry("Maya", 1), name: `<A&"B>` }]);
  const svg = necklaceListSvg(pages);
  assert.match(svg, /width="210mm" height="297mm" viewBox="0 0 210 297"/);
  assert.equal(svg.match(/<path /g)!.length, 2);
  assert.ok(!svg.includes("<A&"));
});

test("names are taken one per line, however they were numbered", () => {
  assert.deepEqual(namesFromText("1. Basith\n2) Ayesha \r\n\n3 - Nimal\n- Jo\n4 Maya  Dil\nAnne-Marie"), ["Basith", "Ayesha", "Nimal", "Jo", "Maya Dil", "Anne-Marie"]);
});

test("what a browser sends: only values the list can hold get through", () => {
  assert.deepEqual(readNecklaceEdit({ design: 5, widthMm: "12.34", making: "engraving", note: "n".repeat(99), businessId: "x", printedAt: 1 }), { design: 5, widthMm: "12.3", making: "engraving", note: "n".repeat(60) });
  assert.deepEqual(readNecklaceEdit({ design: "5", widthMm: "", making: "toString", note: 4 }), {});
  assert.deepEqual(readNecklaceEdit({ design: null, widthMm: 9999 }), { design: null, widthMm: "150" });
  assert.deepEqual(readNecklaceEdit(null), {});
  const id = "0b5f2c1e-1111-4222-8333-444455556666";
  assert.deepEqual(readNecklaceRows([{ id, name: "  Basith " }, { id: "1", name: "Ayesha" }, { id, name: " " }, null]), [{ id, name: "Basith", design: null, widthMm: "40", making: "crafting", note: "", orderId: null }]);
  assert.equal(readNecklaceRows([{ id, name: "Basith", orderId: "cmabcdefgh" }])[0].orderId, null); // an old list can't bring an order
  assert.deepEqual([readNecklaceEdit({ orderId: "cmabcdefgh" }), readNecklaceEdit({ orderId: null }), readNecklaceEdit({ orderId: { not: "" } }), readNecklaceEdit({ orderId: "" })], [{ orderId: "cmabcdefgh" }, { orderId: null }, {}, {}]);
  assert.deepEqual(readNecklaceRows("rows"), []);
});

test("changes not saved yet stay on top of the shared list", () => {
  const [a, b] = ["a", "b"].map((id) => ({ id, name: id, design: null, widthMm: "40", making: "crafting" as const, note: "", orderId: null }));
  const edits = mergeEdits({ a: { design: 2, note: "old" } }, { a: { note: "new" }, gone: { design: 1 } });
  assert.deepEqual(withEdits({ rows: [a, b], printed: [], orders: [] }, edits), { rows: [{ ...a, design: 2, note: "new" }, b], printed: [], orders: [] });
});
