import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanGemDetail, gemDetailLine, gemDetailsFromForm, missingFromCertificate, tidyMeasurements, tradeGemDetailRows } from "../gemDetails";
import { compareItemToCertificate, readStoredSubject } from "../gemlabContract";

const empty = { color: null, origin: null, treatment: null, dimensionsMm: null };

test("measurements are written one way, and words are left alone", () => {
  assert.equal(tidyMeasurements("8.1x6.5*4.2 mm"), "8.1 × 6.5 × 4.2");
  assert.equal(tidyMeasurements("8,10 X 6,50"), "8.10 × 6.50");
  assert.equal(tidyMeasurements("about 8 x 6"), "about 8 x 6");
  assert.equal(cleanGemDetail("dimensionsMm", "  "), null);
  assert.equal(cleanGemDetail("color", "x".repeat(500))!.length, 60);
});

test("a form without the boxes changes nothing; an emptied box clears", () => {
  const form = new FormData();
  assert.deepEqual(gemDetailsFromForm(form), {});
  form.set("origin", " ");
  form.set("color", " Royal  blue ");
  assert.deepEqual(gemDetailsFromForm(form), { origin: null, color: "Royal blue" });
});

test("a certificate only fills empty boxes, and never with 'not requested'", () => {
  const item = { ...empty, color: "Royal blue", cut: null };
  const subject = { color: "Blue", origin: "Not requested", treatment: "No indication of heating", dimensionsMm: "8.10 x 6.20 x 4.10", shape: "Oval", cut: "Mixed cut" };
  assert.deepEqual(missingFromCertificate(item, subject), { treatment: "No indication of heating", dimensionsMm: "8.10 × 6.20 × 4.10", cut: "Oval · Mixed cut" });
  // Cutting a lab's sentence in half could reverse what it says.
  assert.deepEqual(missingFromCertificate({ ...item, cut: "Oval" }, { treatment: "Heated ".repeat(40) }), {});
});

test("one line leaves out what isn't stated; dealers are told treatment isn't", () => {
  assert.equal(gemDetailLine({ color: "Red", origin: null, treatment: "Heated" }), "Red · Heated");
  assert.equal(gemDetailLine(empty), null);
  assert.match(tradeGemDetailRows({ ...empty, category: "LOOSE_STONE" }).find((r) => r.label === "Treatment")!.value!, /Not stated/);
  assert.equal(tradeGemDetailRows({ ...empty, category: "RING" }).find((r) => r.label === "Treatment")!.value, null);
});

test("other words for the same colour or origin are not called a mismatch", () => {
  const rows = compareItemToCertificate(
    { gemstoneType: "Sapphire", caratWeight: 1, cut: "Oval", ...empty, color: "royal blue", origin: "Ceylon" },
    readStoredSubject({
      kind: "GEMSTONE", species: null, variety: "Sapphire", color: "Royal Blue", shape: "Oval", cut: null, weightCarats: "1.00",
      dimensionsMm: null, transparency: null, origin: "Sri Lanka", treatment: null, description: null,
    }),
  );
  const verdict = Object.fromEntries(rows.map((r) => [r.label, r.verdict]));
  assert.equal(verdict.Colour, "match");
  assert.equal(verdict.Origin, "unknown");
  assert.equal(verdict.Treatment, undefined);
});
