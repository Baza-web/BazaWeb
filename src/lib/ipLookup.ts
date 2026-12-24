import { isIP } from "node:net";

/** The file scripts/build-ip-currency.mjs writes; the layout is described there. */
export type IpTable = { buf: Buffer; n4: number; n6: number };

export function parseTable(buf: Buffer): IpTable | null {
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "IPC1") return null;
  const n4 = buf.readUInt32BE(4);
  const n6 = buf.readUInt32BE(8);
  return buf.length === 12 + n4 * 5 + n6 * 9 ? { buf, n4, n6 } : null;
}

/** Index of the last range starting at or before the address. */
function lastAtOrBefore(n: number, startsAfter: (i: number) => boolean): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (startsAfter(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo - 1;
}

/** 0 = unknown, else 1 + index in CURRENCY_CODES. */
export function lookupIp({ buf, n4, n6 }: IpTable, raw: string): number {
  const ip = raw.trim().replace(/^::ffff:(?=\d+\.)/i, "").replace(/%.*$/, "");
  const kind = isIP(ip);
  if (kind === 4) {
    const value = ip.split(".").reduce((n, part) => n * 256 + Number(part), 0);
    const i = lastAtOrBefore(n4, (k) => buf.readUInt32BE(12 + k * 4) > value);
    return i < 0 ? 0 : buf[12 + n4 * 4 + i];
  }
  if (kind === 6) {
    const [head, tail] = ip.split("::");
    const h = head ? head.split(":") : [];
    const t = tail ? tail.split(":") : [];
    const groups = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
    const value = groups.slice(0, 4).reduce((n, g) => n * BigInt(65536) + BigInt(parseInt(g || "0", 16) || 0), BigInt(0));
    const base = 12 + n4 * 5;
    const i = lastAtOrBefore(n6, (k) => buf.readBigUInt64BE(base + k * 8) > value);
    return i < 0 ? 0 : buf[base + n6 * 8 + i];
  }
  return 0;
}
