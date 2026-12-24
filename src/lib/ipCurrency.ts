import "server-only";
import fs from "node:fs";
import path from "node:path";
import { CURRENCY_CODES, type CurrencyCode } from "./currency";
import { lookupIp, parseTable, type IpTable } from "./ipLookup";

let table: IpTable | null | undefined;

/**
 * The currency people at this address most likely use, or null. A first guess
 * only, made from a table on this server (scripts/build-ip-currency.mjs): the
 * address is never sent anywhere, stored or logged.
 */
export function currencyForIp(ip: string | null | undefined): CurrencyCode | null {
  if (!ip) return null;
  if (table === undefined) {
    try {
      table = parseTable(fs.readFileSync(path.join(process.cwd(), "src/data/ip-currency.bin")));
    } catch {
      table = null; // no table: visitors simply start in US dollars
    }
  }
  const index = table ? lookupIp(table, ip) : 0;
  return index > 0 ? (CURRENCY_CODES[index - 1] ?? null) : null;
}
