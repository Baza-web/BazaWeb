import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesPlatformPrincipal } from "../src/lib/platformPrincipalPolicy";

test("deployment authority is explicitly bound to both immutable identity IDs", () => {
  const a = { businessId: "trusted-business", staffId: "trusted-staff" };
  const b = { businessId: "foreign-business", staffId: "foreign-staff", email: "same@example.invalid" };
  assert.equal(matchesPlatformPrincipal("trusted-business:trusted-staff", a), true);
  assert.equal(matchesPlatformPrincipal("trusted-business:trusted-staff", b), false);
  assert.equal(matchesPlatformPrincipal("trusted-business:trusted-staff", { ...a, businessId: b.businessId }), false);
  assert.equal(matchesPlatformPrincipal("trusted-business:trusted-staff", { ...a, staffId: b.staffId }), false);
  assert.equal(matchesPlatformPrincipal("trusted-business:trusted-staff, foreign-business:foreign-staff", b), true);
  for (const bad of [undefined, "", "same@example.invalid", "trusted-business", "trusted-business:trusted-staff:", "trusted-business:trusted-staff,", "trusted-business:trusted-staff,trusted-business:trusted-staff", "trusted-business:trusted-staff,not-a-tuple"]) {
    assert.equal(matchesPlatformPrincipal(bad, a), false);
  }
  assert.equal(matchesPlatformPrincipal("trusted-business:trusted-staff", { businessId: "trusted-business", staffId: "" }), false);
});
