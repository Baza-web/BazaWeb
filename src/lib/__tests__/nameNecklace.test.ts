import { test } from "node:test";
import assert from "node:assert/strict";
import { LONGEST_LETTERING, cleanLettering, cleanNecklaceName, designFor, formatMm, letteringWords, necklaceFileName, necklaceHeightMm, necklaceSvgFile, necklaceWidthMm } from "../nameNecklace";
import { drawNecklaceDesigns } from "../nameNecklaceOutlines";

test("twelve designs, numbered 1 to 12, each a drawing that starts at its own corner", () => {
  const designs = drawNecklaceDesigns("Basith");
  assert.deepEqual(designs.map((d) => d.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(new Set(designs.map((d) => d.path)).size, 12);
  for (const d of designs) {
    const numbers = d.path.match(/-?[\d.]+/g)!.map(Number);
    const xs = numbers.filter((_, i) => i % 2 === 0);
    const ys = numbers.filter((_, i) => i % 2 === 1);
    assert.equal(Math.min(...xs), 0, d.fontName);
    assert.equal(Math.min(...ys), 0, d.fontName);
    assert.equal(Math.max(...xs), d.width, d.fontName);
    assert.equal(Math.max(...ys), d.height, d.fontName);
    assert.ok(d.width > d.height, d.fontName);
  }
});

test("separate parts are counted: the dot of an i is one, the hole in an o is not", () => {
  const lobster = (name: string) => drawNecklaceDesigns(name)[3].parts;
  assert.equal(lobster("o"), 1);
  assert.equal(lobster("i"), 2);
  assert.equal(lobster("A B"), 2);
});

test("letters are drawn holding together in every design", () => {
  // No dots, accents or loose crossbars (an F has one in some scripts) in these, so each must be a single piece.
  for (const name of ["Emma", "Sarath", "Ayesha", "Suraya", "Dan", "Lola", "NOAH"]) {
    assert.deepEqual(drawNecklaceDesigns(name).filter((d) => d.parts !== 1).map((d) => `${name} ${d.number}: ${d.parts}`), []);
  }
});

test("accents and two-word names are drawn; letters a font lacks leave the design empty instead of a box", () => {
  for (const name of ["Zoë", "Anne-Marie", "D'Or", "José & Mia"]) {
    assert.ok(drawNecklaceDesigns(name).some((d) => d.path), name);
  }
  for (const name of ["සිතුමි", "محمد", "Amy 💎"]) {
    assert.ok(drawNecklaceDesigns(name).every((d) => d.path === "" && d.parts === 0), name);
  }
});

test("names are tidied and kept to a length that fits", () => {
  assert.equal(cleanNecklaceName("  Mary \n  Ann "), "Mary Ann");
  assert.equal(cleanNecklaceName(undefined), "");
  assert.equal(Array.from(cleanNecklaceName("a".repeat(99))).length, 24);
});

test("sizes stay in proportion and in range", () => {
  assert.equal(necklaceHeightMm({ width: 2000, height: 500 }, 40), 10);
  const box = { width: 2000, height: 500 };
  assert.equal(necklaceWidthMm(box, "width", 45), 45);
  assert.equal(necklaceWidthMm(box, "height", 12), 48);
  for (const d of drawNecklaceDesigns("Basith")) {
    assert.equal(formatMm(necklaceHeightMm(d, necklaceWidthMm(d, "height", 12.5))), "12.5", `design ${d.number} is as high as asked`);
  }
  assert.equal(necklaceWidthMm(box, "width", 999), 150);
  assert.equal(necklaceWidthMm({ width: 500, height: 1000 }, "width", 999), 75, "a tall single letter still fits the sheet");
  for (const nothing of [NaN, 0, -5]) assert.equal(necklaceWidthMm(box, "width", nothing), 40);
});

test("the cutting file is in millimetres, and file names are safe", () => {
  const svg = necklaceSvgFile({ number: 5, fontName: "x", path: "M0 0L2000 0L2000 500Z", width: 2000, height: 500, parts: 1 }, 40);
  assert.match(svg, /width="40mm" height="10mm" viewBox="0 0 2000 500"/);
  assert.equal(necklaceFileName("Zoë / Mia", "designs.png"), "Zoe-Mia-designs.png");
  assert.equal(necklaceFileName("සිතුමි", "designs.png"), "name-designs.png");
});

test("engraving drops the bar that only holds a cut-out name together; every other design is the one the client saw", () => {
  const designs = drawNecklaceDesigns("Dan");
  assert.deepEqual(designs.filter((d) => designFor(d, "engraving").path !== d.path).map((d) => d.number), [12]);
  assert.ok(designs.every((d) => designFor(d, "crafting") === d));
  const plate = designFor(designs[11], "engraving");
  assert.ok(plate.path && plate.height > 0 && plate.number === 12);
});

test("a buyer's letters are short and clean, and read well in a message", () => {
  assert.equal(cleanLettering("  Amina \n &  Jo "), "Amina & Jo");
  assert.equal(cleanLettering("x".repeat(40)).length, LONGEST_LETTERING);
  assert.equal(letteringWords("Jo", 5), "“Jo”, design 5");
  assert.equal(letteringWords("Jo", null), "“Jo”");
});
