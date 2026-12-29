import assert from "node:assert/strict";
import test from "node:test";
import { parsePublicCheck, readPrintedCode, whyNotThisPiece } from "../gemlabContract";
import { labIn, labNameFrom, reportTitle, soundsLikeOurs, stillChecked } from "../stoneReportRules";
import { typedSellerDetails } from "../sellerDetails";

const TOKEN = "4sPq7Kd2mNvXw9RtYb3HjE";

test("what a scan, a link or typing leads to", () => {
  assert.deepEqual(readPrintedCode(`https://gemlab.example.com/verify/qr/${TOKEN}`), { qr: TOKEN });
  assert.deepEqual(readPrintedCode(` ${TOKEN} `), { qr: TOKEN });
  assert.deepEqual(readPrintedCode("https://gemlab.example.com/verify/GRL-2026-000005?x=1"), { number: "GRL-2026-000005" });
  assert.deepEqual(readPrintedCode("GRL-2026-000005"), { number: "GRL-2026-000005" });
  for (const bad of ["", "https://evil.example.com/other/thing", "https://gemlab.example.com/verify/qr/short", "https://x.example.com/verify/%E0%A4%A", "/", "<b>"]) assert.equal(readPrintedCode(bad), null, bad);
});

const answer = (over: object = {}) => ({
  status: "VALID",
  certificateNumber: "GRL-2026-000006",
  type: "GEMSTONE_IDENTIFICATION",
  issuedAt: "2026-05-02T00:00:00.000Z",
  laboratory: { name: "Gem Research Lab Ceylon", logoUrl: null },
  subject: { kind: "gemstone", species: "Corundum", variety: "Blue sapphire", color: "Blue", shape: "Oval", weightCarats: 2.01 },
  data: { originOpinion: "Sri Lanka", treatmentDisclosure: "No indications of heating" },
  ...over,
});

test("the lab's public answer", () => {
  const good = parsePublicCheck(answer())!;
  assert.equal(good.status, "ISSUED");
  assert.equal(good.certificate!.subject.weightCarats, "2.01");
  assert.equal(good.certificate!.subject.origin, "Sri Lanka");
  assert.equal(parsePublicCheck({ status: "NOT_FOUND" }), null);
  assert.equal(parsePublicCheck({ status: "SOMETHING" }), undefined);
  assert.equal(parsePublicCheck(answer({ laboratory: null })), undefined, "no lab, no answer");
  assert.equal(parsePublicCheck(answer({ subject: {} })), undefined, "a valid one always says what it is about");
  const gone = parsePublicCheck({ status: "REVOKED", certificateNumber: "GRL-2026-000008", laboratory: { name: "Gem Research Lab Ceylon" }, revokedAt: "2026-06-01" })!;
  assert.deepEqual([gone.status, gone.certificate], ["REVOKED", null]);
});

test("a certificate only stands on a piece it can be about", () => {
  const { subject } = parsePublicCheck(answer())!.certificate!;
  const stone = { category: "LOOSE_STONE", gemstoneType: "Sapphire", caratWeight: 2.01, grossWeightG: null };
  const scanned = { proven: false };
  assert.equal(whyNotThisPiece(stone, subject, scanned), null);
  assert.equal(whyNotThisPiece({ ...stone, caratWeight: 2.03 }, subject, scanned), null, "0.02 ct is the scales");
  assert.match(whyNotThisPiece({ ...stone, caratWeight: 2.05 }, subject, scanned)!, /2\.01 ct.*2\.05 ct/);
  assert.match(whyNotThisPiece({ ...stone, caratWeight: null }, subject, scanned)!, /weight/);
  assert.match(whyNotThisPiece({ ...stone, gemstoneType: "Ruby" }, subject, scanned)!, /Blue sapphire.*Ruby/);
  for (const same of ["Padparadscha", "Natural corundum", "Royal blue sapphire", null]) assert.equal(whyNotThisPiece({ ...stone, gemstoneType: same }, subject, scanned), null, String(same));
  assert.equal(whyNotThisPiece({ ...stone, caratWeight: null, gemstoneType: "Ruby" }, subject, { proven: true }), null, "from the shop's own lab");
  assert.match(whyNotThisPiece({ ...stone, caratWeight: 3 }, subject, { proven: true })!, /3 ct/, "but a wrong weight never");
  assert.match(whyNotThisPiece(stone, { ...subject, kind: "JEWELLERY" }, scanned)!, /jewellery/);
});

test("reports from other labs", () => {
  assert.equal(labNameFrom(" grs "), "GRS");
  assert.equal(labNameFrom("gubelin"), "Gübelin");
  assert.equal(labNameFrom("Colombo Gem Lab"), "Colombo Gem Lab");
  assert.equal(labIn("GIA 5201234567"), "GIA");
  assert.equal(labIn("GRS2024-091"), "GRS");
  assert.equal(labIn("digital copy, giant"), null);
  assert.ok(["GemLog", "Gem Log Lab", "GemLab OS", "GemLog partner lab", "Partner Lab"].every(soundsLikeOurs));
  assert.ok(!soundsLikeOurs("GRS Gemresearch Swisslab"));
  const day = new Date("2026-12-01");
  assert.equal(stillChecked({ checkedAt: day, checkedCarats: 2 }, 2), day);
  assert.equal(stillChecked({ checkedAt: day, checkedCarats: 2 }, 2.1), null, "another weight, another stone");
  assert.equal(reportTitle({ labName: "GRS", checkedAt: null }), "GRS report, says the seller");
  assert.equal(reportTitle({ labName: "GRS", checkedAt: day }), "Verified by GRS");
});

test("business details", () => {
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return typedSellerDetails(f);
  };
  const person = { sellerKind: "PERSON", sellerLegalName: "Test  Person", sellerRegNumber: "", sellerAddress: "1 Test Road, Colombo", sellerCountry: "Sri Lanka" };
  assert.deepEqual(form(person), { sellerKind: "PERSON", sellerLegalName: "Test Person", sellerRegNumber: null, sellerAddress: "1 Test Road, Colombo", sellerCountry: "Sri Lanka" });
  const field = (o: object) => (form({ ...person, ...o }) as { field?: string }).field;
  assert.equal(field({ sellerKind: "COMPANY" }), "sellerRegNumber");
  assert.equal(field({ sellerKind: "x" }), "sellerKind");
  assert.equal(field({ sellerAddress: "here" }), "sellerAddress");
});
