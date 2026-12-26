import { test } from "node:test";
import assert from "node:assert/strict";
import { daysBetween, daysOutPhrase, daysOutText, formatCarats, outFlag, parseScanInput, LONG_OUT_DAYS } from "../custodyLabels";

const day = 86_400_000;
const now = new Date("2026-12-23T10:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * day);

test("daysBetween counts calendar days in the shop's time zone and never goes negative", () => {
  assert.equal(daysBetween(ago(0), now), 0);
  // 23:50 and 00:10 the next day in Colombo: another day, though only 20 minutes.
  assert.equal(daysBetween("2026-12-22T18:20:00Z", "2026-12-22T18:40:00Z"), 1);
  // 00:10 and 23:50 of one day: the same day, though nearly 24 hours.
  assert.equal(daysBetween("2026-12-22T18:40:00Z", "2026-12-23T18:20:00Z"), 0);
  assert.equal(daysBetween(ago(1), now), 1);
  assert.equal(daysBetween(ago(45), now), 45);
  assert.equal(daysBetween(new Date(now.getTime() + 5 * day), now), 0);
});

test("outFlag: overdue wins when an expected-back date has passed", () => {
  assert.deepEqual(outFlag(ago(10), ago(4), now), { level: "overdue", text: "Overdue by 4 days" });
  assert.deepEqual(outFlag(ago(10), ago(1), now), { level: "overdue", text: "Overdue by 1 day" });
  assert.equal(outFlag(ago(10), new Date(now.getTime() - 1000), now).text, "Due back today");
});

test("outFlag: long outstanding only when no date was promised", () => {
  assert.deepEqual(outFlag(ago(LONG_OUT_DAYS), null, now), { level: "long", text: `Long outstanding — ${LONG_OUT_DAYS} days` });
  assert.equal(outFlag(ago(LONG_OUT_DAYS - 1), null, now).level, "ok");
  // 60 days out but not yet due back: nothing to flag.
  assert.equal(outFlag(ago(60), new Date(now.getTime() + day), now).level, "ok");
});

test("daysOutText", () => {
  assert.equal(daysOutText(0), "Today");
  assert.equal(daysOutText(1), "1 day");
  assert.equal(daysOutText(12), "12 days");
  assert.equal(daysOutPhrase(0), "sent today");
  assert.equal(daysOutPhrase(12), "12 days out");
});

test("parseScanInput: full scanned URL ending in /q/{code}", () => {
  assert.equal(parseScanInput("https://operation.baza-boutique.com/q/K7M2P9QX").qrCode, "K7M2P9QX");
  assert.equal(parseScanInput("  https://operation.baza-boutique.com/q/K7M2P9QX/  ").qrCode, "K7M2P9QX");
  assert.equal(parseScanInput("http://localhost:3300/q/K7M2P9QX?src=label").qrCode, "K7M2P9QX");
});

test("parseScanInput: bare 8-character code is tried as a QR code AND as a stock number", () => {
  assert.deepEqual(parseScanInput("K7M2P9QX"), { qrCode: "K7M2P9QX", sku: "K7M2P9QX" });
});

test("parseScanInput: anything else is only a stock number", () => {
  assert.deepEqual(parseScanInput(" GS-1001 "), { qrCode: null, sku: "GS-1001" });
  assert.deepEqual(parseScanInput("blue sapphire"), { qrCode: null, sku: "blue sapphire" });
  assert.deepEqual(parseScanInput(""), { qrCode: null, sku: "" });
  // A URL that isn't a /q/ link is not a QR code.
  assert.equal(parseScanInput("https://example.com/shop/GS-1001").qrCode, null);
});

test("formatCarats", () => {
  assert.equal(formatCarats(1.5), "1.5 ct");
  assert.equal(formatCarats(2.345), "2.35 ct");
  assert.equal(formatCarats(null), "—");
});
