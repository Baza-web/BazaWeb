import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { askingPrice, crossRate, CURRENCY_CODES, dealerPrice, fromBook, isUsableRate, toBook } from "../currency";
import { lookupIp, parseTable } from "../ipLookup";
import { metalPrices, parseRateFile, pricedIn, withoutJumps, type RateTable } from "../rateMath";
import { lineRevenue, outstandingOf, paymentEffect, rateLooksWrong, saleMoney, type OpenSale } from "../saleMoney";

const USD_RATES = { THB: 34.15, LKR: 333.56, EUR: 0.86 };

test("crossRate: either direction, through the US dollar, and null when a rate is missing", () => {
  assert.equal(crossRate("USD", "LKR", USD_RATES), 333.56);
  assert.ok(Math.abs(crossRate("THB", "LKR", USD_RATES)! - 9.7675) < 0.001);
  assert.ok(Math.abs(crossRate("LKR", "USD", USD_RATES)! - 1 / 333.56) < 1e-9);
  assert.equal(crossRate("THB", "THB", {}), 1);
  assert.equal(crossRate("GBP", "LKR", USD_RATES), null);
});

test("conversion rounds to two decimals, yen to none; unusable rates are recognised", () => {
  assert.equal(toBook(1234.56, 333.56, "LKR"), 411799.83);
  assert.equal(toBook(10, 155.555, "JPY"), 1556);
  assert.equal(fromBook(1000, 34.15, "USD"), 29.28);
  for (const bad of [0, -1, NaN, Infinity, 100_001, "3", null]) assert.equal(isUsableRate(bad), false);
});

test("the owner's own price wins over its converted copy", () => {
  const stone = { sellingPrice: 333560, tradePrice: 300204, priceCurrency: "USD", sellingPriceCurrency: 1000, tradePriceCurrency: 900 };
  assert.deepEqual(askingPrice(stone, "LKR"), { amount: 1000, currency: "USD" });
  assert.deepEqual(dealerPrice(stone, "LKR"), { amount: 900, currency: "USD" });
  const local = { sellingPrice: 500, tradePrice: null, priceCurrency: null, sellingPriceCurrency: null, tradePriceCurrency: null };
  assert.deepEqual(askingPrice(local, "LKR"), { amount: 500, currency: "LKR" });
  assert.equal(dealerPrice(local, "LKR"), null);
});

const table: RateTable = { book: "LKR", day: null, rates: { USD: { rate: 333.56, source: "published" } } };

test("pricedIn: stores both prices, clears them for the books' currency, refuses a currency without a rate", () => {
  assert.deepEqual(pricedIn("USD", { selling: 1000, trade: 900 }, table), {
    data: { sellingPrice: 333560, tradePrice: 300204, priceCurrency: "USD", sellingPriceCurrency: 1000, tradePriceCurrency: 900 },
  });
  assert.deepEqual(pricedIn("LKR", { selling: 5, trade: null }, table), {
    data: { sellingPrice: 5, tradePrice: null, priceCurrency: null, sellingPriceCurrency: null, tradePriceCurrency: null },
  });
  assert.ok("error" in pricedIn("THB", { selling: 5, trade: null }, table));
});

test("metalPrices: a gram in the shop's currency, through the shop's own dollar rate, and nothing without a dollar rate", () => {
  const day = new Date("2026-12-23T00:00:00Z");
  const before = { day, perUsd: { ...USD_RATES, XAU: 1 / 3000 } };
  const published = { day, fetchedAt: day, previous: before, perUsd: { ...USD_RATES, XAU: 1 / 3110.34768 } };
  const gold = metalPrices(published, table).XAU!;
  assert.ok(Math.abs(gold.usdPerOunce - 3110.34768) < 1e-6);
  assert.ok(Math.abs(gold.perGram - 100 * 333.56) < 1e-6);
  assert.ok(Math.abs(gold.change! - 0.0367826) < 1e-6);
  assert.equal(metalPrices(published, table).XAG, undefined);
  assert.ok(Math.abs(metalPrices(published, { book: "USD", day, rates: {} }).XAU!.perGram - 100) < 1e-6);
  assert.deepEqual(metalPrices(published, { book: "LKR", day, rates: {} }), {});
  assert.deepEqual(metalPrices(null, table), {});
});

test("parseRateFile: reads the published file and rejects anything else", () => {
  const good = parseRateFile({ date: "2026-12-23", usd: { thb: 34.15, lkr: 333.56, eur: 0.86, gbp: -1, xyz: 4 } });
  assert.equal(good?.day.toISOString(), "2026-12-23T00:00:00.000Z");
  assert.deepEqual(good?.perUsd, { THB: 34.15, LKR: 333.56, EUR: 0.86 });
  for (const bad of [null, "x", {}, { date: "yesterday", usd: { thb: 1, lkr: 1, eur: 1 } }, { date: "2026-12-23", usd: { thb: 34 } }]) {
    assert.equal(parseRateFile(bad), null);
  }
});

test("withoutJumps: a wild figure is held back once, and believed when the next day agrees", () => {
  const first = withoutJumps({ THB: 3.4, LKR: 334 }, USD_RATES);
  assert.equal(first.perUsd.THB, 34.15);
  assert.equal(first.perUsd.LKR, 334);
  assert.deepEqual(first.held, { THB: 3.4 });
  assert.equal(withoutJumps({ THB: 3.41 }, first.perUsd, first.held).perUsd.THB, 3.41);
  assert.equal(withoutJumps({ THB: 60 }, first.perUsd, first.held).perUsd.THB, 34.15);
  assert.deepEqual(withoutJumps(USD_RATES, null).perUsd, USD_RATES);
});

test("saleMoney: a sale in the books' currency is unchanged; a foreign one always adds up in the books", () => {
  const local = saleMoney({ lines: [{ quantity: 2, priceEach: 100 }], discount: 20, taxPercent: 10, tax: 0, paid: 50, currency: "LKR", book: "LKR", rate: 1 });
  assert.deepEqual(local.books, { subtotal: 200, discount: 20, tax: 18, total: 198, paid: 50 });
  assert.equal(local.status, "PARTIAL");

  // Many awkward rates: subtotal − discount + tax = total, and paid in full means exactly the total.
  for (let i = 1; i <= 500; i++) {
    const rate = 0.0031 * i * i + 0.37;
    const m = saleMoney({
      lines: [{ quantity: 3, priceEach: 33.33 + i / 7 }, { quantity: 1, priceEach: 0.01 * i }],
      discount: i / 13, taxPercent: 7, tax: 0, paid: 1e9, currency: "USD", book: "LKR", rate,
    });
    const b = m.books;
    assert.ok(Math.abs(b.subtotal - b.discount + b.tax - b.total) < 0.005, `rate ${rate}`);
    assert.equal(b.paid, b.total);
  }
});

const usdSale: OpenSale = { total: 333560, amountPaid: 133424, currency: "USD", exchangeRate: 333.56, totalInCurrency: 1000, paidInCurrency: 400 };

test("paymentEffect: dollars on a dollar invoice at a better rate clear it and leave an exchange gain", () => {
  assert.deepEqual(outstandingOf(usdSale, "LKR"), { amount: 600, currency: "USD" });
  const e = paymentEffect(usdSale, "LKR", { currency: "USD", amount: 600, rate: 340 })!;
  assert.equal(e.clears, true);
  assert.equal(e.settledInBooks, 200136);
  assert.equal(e.exchangeDifference, 3864); // 600 × 340 − 200,136
});

test("paymentEffect: rupees on a dollar invoice settle dollars at the day's rate, here at a loss", () => {
  const e = paymentEffect(usdSale, "LKR", { currency: "LKR", amount: 33000, rate: 330 })!;
  assert.equal(e.settledInCurrency, 100);
  assert.equal(e.settledInBooks, 33356);
  assert.equal(e.exchangeDifference, -356);
  assert.equal(e.received, null);
  assert.equal(e.clears, false);
});

test("paymentEffect: baht on a rupee invoice; a third currency on a dollar invoice is refused", () => {
  const local: OpenSale = { total: 1000, amountPaid: 0, currency: null, exchangeRate: null, totalInCurrency: null, paidInCurrency: null };
  const e = paymentEffect(local, "LKR", { currency: "THB", amount: 50, rate: 9.8 })!;
  assert.equal(e.settledInBooks, 490);
  assert.equal(e.exchangeDifference, 0);
  assert.deepEqual(e.received, { currency: "THB", amount: 50, rate: 9.8 });
  assert.equal(paymentEffect(usdSale, "LKR", { currency: "THB", amount: 50, rate: 9.8 }), null);
});

test("rateLooksWrong: a slipped decimal, not an ordinary difference", () => {
  assert.equal(rateLooksWrong(33.35, 333.5), true);
  assert.equal(rateLooksWrong(340, 333.5), false);
  assert.equal(rateLooksWrong(5, undefined), false);
});

test("the address table lists currencies in the same order as CURRENCY_CODES, and finds known addresses", () => {
  const script = fs.readFileSync("scripts/build-ip-currency.mjs", "utf8");
  assert.deepEqual(JSON.parse(script.match(/const ORDER = (\[[^\]]+\])/)![1]), [...CURRENCY_CODES]);
  const ips = parseTable(fs.readFileSync("src/data/ip-currency.bin"))!;
  const currency = (ip: string) => CURRENCY_CODES[lookupIp(ips, ip) - 1] ?? null;
  assert.equal(currency("8.8.8.8"), "USD");
  assert.equal(currency("::ffff:8.8.8.8"), "USD");
  assert.equal(currency("203.150.1.1"), "THB"); // a Bangkok provider
  assert.equal(currency("112.134.1.1"), "LKR"); // Sri Lanka Telecom
  assert.equal(currency("2001:4860:4860::8888"), "USD");
  for (const none of ["127.0.0.1", "10.1.2.3", "::1", "not an address", ""]) assert.equal(currency(none), null);
  assert.equal(parseTable(Buffer.from("nonsense")), null);
});

test("lineRevenue: the lines of a sale add up to what it brought in after its discount", () => {
  const sale = { subtotal: 1000, discount: 100 };
  const lines = [{ priceEach: 300, quantity: 2 }, { priceEach: 400, quantity: 1 }];
  assert.deepEqual(lines.map((l) => Math.round(lineRevenue(l, sale) * 100) / 100), [540, 360]);
  assert.equal(lineRevenue(lines[1], { subtotal: 1000, discount: 0 }), 400);
  assert.equal(lineRevenue(lines[1], { subtotal: 0, discount: 0 }), 400);
  assert.equal(lineRevenue(lines[1], { subtotal: 1000, discount: 1500 }), 0);
});
