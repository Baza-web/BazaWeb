import crypto from "node:crypto";

/**
 * The 6-digit codes an authenticator app shows (RFC 6238: SHA-1, 30 seconds,
 * 6 digits, which is what every such app expects). No database: see phoneCode.ts.
 */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

export const newSecret = () => toBase32(crypto.randomBytes(20));

export function toBase32(bytes: Buffer): string {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? []).map((five) => ALPHABET[parseInt(five.padEnd(5, "0"), 2)]).join("");
}

function fromBase32(text: string): Buffer {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export const stepAt = (now: number) => Math.floor(now / STEP_MS);

export function codeForStep(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Which step a code belongs to: now, or one either side for a phone whose clock is a little off. Null: a wrong code. */
export function stepOfCode(secret: string, code: string, now: number): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const typed = Buffer.from(code);
  for (const step of [stepAt(now), stepAt(now) - 1, stepAt(now) + 1]) {
    if (crypto.timingSafeEqual(typed, Buffer.from(codeForStep(secret, step)))) return step;
  }
  return null;
}

/** What the QR code holds, and what "Open my code app" opens. */
export function setupLink(secret: string, account: string, issuer: string): string {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?${new URLSearchParams({ secret, issuer }).toString().replace(/\+/g, "%20")}`;
}
