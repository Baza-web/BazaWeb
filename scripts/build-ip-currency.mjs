/**
 * Builds src/data/ip-currency.bin: which currency people at an IP address
 * most likely use. Run by hand every few months:
 *
 *   npm pack @ip-location-db/geo-whois-asn-country   (public domain, CC0)
 *   tar xzf ip-location-db-*.tgz
 *   node scripts/build-ip-currency.mjs package
 *
 * Only a first guess for a price shown to a visitor, so the table keeps just
 * the currencies the platform knows and merges everything else into "none".
 * Looking an address up never leaves this server.
 *
 * Format (big-endian): "IPC1", uint32 n4, uint32 n6,
 *   n4 × uint32 range starts, n4 × uint8 currency,
 *   n6 × uint64 range starts (first 64 bits of the address), n6 × uint8 currency.
 * Currency = 0 for none, else 1 + index in ORDER, which must match
 * CURRENCY_CODES in src/lib/currency.ts (a unit test checks it).
 */
import fs from "node:fs";
import path from "node:path";

const ORDER = ["USD", "THB", "LKR", "EUR", "GBP", "HKD", "INR", "CNY", "JPY", "SGD", "AED", "AUD", "CHF"];
const COUNTRIES = {
  USD: "US PR GU VI AS MP EC SV PA",
  THB: "TH",
  LKR: "LK",
  EUR: "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK MC SM VA AD ME XK",
  GBP: "GB IM JE GG",
  HKD: "HK",
  INR: "IN",
  CNY: "CN",
  JPY: "JP",
  SGD: "SG",
  AED: "AE",
  AUD: "AU",
  CHF: "CH LI",
};
const byCountry = new Map(Object.entries(COUNTRIES).flatMap(([c, list]) => list.split(" ").map((cc) => [cc, ORDER.indexOf(c) + 1])));

function v4(ip) {
  return ip.split(".").reduce((n, part) => n * 256 + Number(part), 0);
}
/** First 64 bits of an IPv6 address. */
function v6(ip) {
  const [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  return groups.slice(0, 4).reduce((n, g) => (n << 16n) | BigInt(parseInt(g || "0", 16)), 0n);
}

/** Sorted [start, currency] with gaps as 0 and equal neighbours merged. */
function ranges(file, parse, one, max) {
  const out = [];
  const push = (start, c) => {
    const last = out.at(-1);
    if (last && last[0] === start) last[1] = c;
    else if (!last || last[1] !== c) out.push([start, c]);
  };
  let next = one - one; // 0 or 0n
  push(next, 0);
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line) continue;
    const [a, b, cc] = line.trim().split(",");
    const start = parse(a);
    const end = parse(b);
    if (start > next) push(next, 0);
    if (start >= next) push(start, byCountry.get(cc) ?? 0);
    if (end + one > next) next = end + one;
  }
  if (next < max) push(next, 0);
  // A start reached twice can leave equal neighbours behind.
  return out.filter((r, i) => i === 0 || r[1] !== out[i - 1][1]);
}

const dir = process.argv[2];
if (!dir) throw new Error("Give the folder with the two CSV files.");
const r4 = ranges(path.join(dir, "geo-whois-asn-country-ipv4.csv"), v4, 1, 2 ** 32);
const r6 = ranges(path.join(dir, "geo-whois-asn-country-ipv6.csv"), v6, 1n, 2n ** 64n);
const out = Buffer.alloc(12 + r4.length * 5 + r6.length * 9);
out.write("IPC1", 0, "ascii");
out.writeUInt32BE(r4.length, 4);
out.writeUInt32BE(r6.length, 8);
let at = 12;
for (const [s] of r4) at = out.writeUInt32BE(s, at);
for (const [, c] of r4) at = out.writeUInt8(c, at);
for (const [s] of r6) at = out.writeBigUInt64BE(s, at);
for (const [, c] of r6) at = out.writeUInt8(c, at);
fs.writeFileSync(new URL("../src/data/ip-currency.bin", import.meta.url), out);
console.log(`${r4.length} IPv4 + ${r6.length} IPv6 ranges, ${out.length} bytes`);
