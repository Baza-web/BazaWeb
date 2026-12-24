import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIENT_SYSTEMS, cleanAccount, connectionState, mayUse } from "../clientSystems";
import { SUPPORT_SYSTEMS } from "../supportRules";

test("who may use a system", () => {
  const on = { active: true, clientId: "c" };
  const off = { active: false, clientId: "c" };
  assert.equal(mayUse(on, false), true);
  assert.equal(mayUse(on, true), true);
  assert.equal(mayUse(off, false), false);
  assert.equal(mayUse(off, true), false);
  // Not on anyone's list: allowed until the system is told to be strict.
  for (const unknown of [null, { active: true, clientId: null }]) {
    assert.equal(mayUse(unknown, false), true);
    assert.equal(mayUse(unknown, true), false);
  }
  // Switched off once, then taken from the client: still off.
  assert.equal(mayUse({ active: false, clientId: null }, false), false);
});

test("one spelling per account", () => {
  assert.equal(cleanAccount("  Gem-Research-Lab-Ceylon "), "gem-research-lab-ceylon");
  assert.equal(cleanAccount("https://Shop.example.com/"), "shop.example.com");
  for (const bad of ["", "   ", "two words", "a\nb", "x".repeat(191), null, 7, {}]) assert.equal(cleanAccount(bad), null);
});

test("a connection is only called working while the system really asks", () => {
  const now = Date.UTC(2027, 0, 2);
  assert.equal(connectionState(undefined, now), "none");
  assert.equal(connectionState({ lastUsedAt: null }, now), "waiting");
  assert.equal(connectionState({ lastUsedAt: new Date(now - 3_600_000) }, now), "working");
  assert.equal(connectionState({ lastUsedAt: new Date(now - 25 * 3_600_000) }, now), "silent");
});

test("the same system has the same key in the client list, the help desk and the menu; trading is not for clients", () => {
  const help = new Set(SUPPORT_SYSTEMS.map((s) => s.key));
  for (const key of ["gemlab-os", "content-engine", "ceylon-tea", "realty-os"]) assert.ok(help.has(key) && CLIENT_SYSTEMS.some((s) => s.key === key));
  assert.ok(!CLIENT_SYSTEMS.some((s) => /trad|gemlog/.test(s.key)));
});
