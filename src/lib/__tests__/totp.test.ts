import { test } from "node:test";
import assert from "node:assert/strict";
import { codeForStep, newSecret, setupLink, stepAt, stepOfCode, toBase32 } from "../totp";

const secret = toBase32(Buffer.from("12345678901234567890"));

test("the codes of RFC 6238, last 6 digits", () => {
  assert.equal(secret, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  const known: [number, string][] = [
    [59, "287082"],
    [1111111109, "081804"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ];
  for (const [seconds, code] of known) assert.equal(codeForStep(secret, stepAt(seconds * 1000)), code);
});

test("a code counts for its own half minute and one either side", () => {
  const now = 1_800_000_015_000;
  const step = stepAt(now);
  for (const near of [-1, 0, 1]) assert.equal(stepOfCode(secret, codeForStep(secret, step + near), now), step + near);
  for (const far of [-2, 2]) assert.equal(stepOfCode(secret, codeForStep(secret, step + far), now), null);
  for (const wrong of ["", "12345", "1234567", "abcdef", "１２３４５６"]) assert.equal(stepOfCode(secret, wrong, now), null);
});

test("a new secret is 160 bits and fits the app's link", () => {
  const fresh = newSecret();
  assert.match(fresh, /^[A-Z2-7]{32}$/);
  assert.notEqual(fresh, newSecret());
  assert.equal(setupLink(fresh, "a@b.com", "GemLog OS"), `otpauth://totp/GemLog%20OS%3Aa%40b.com?secret=${fresh}&issuer=GemLog%20OS`);
});
