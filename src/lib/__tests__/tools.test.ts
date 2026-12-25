import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { canOpen, cleanTools, TOOLS } from "../tools";

const APP = path.join(__dirname, "../../app");

test("a business without a list has the whole system", () => {
  for (const p of ["/accounting", "/travel", "/inventory/booths", "/a-page-added-later"]) assert.equal(canOpen([], p), true);
});

test("one tool opens its own pages and nothing else", () => {
  const open = ["/roster", "/attendance", "/leave", "/accounting/payroll", "/accounting/payroll/x", "/staff/abc", "/dashboard", "/settings"];
  const shut = ["/accounting", "/accounting/payroll-secret", "/rosters", "/sales", "/inventory", "/customers", "/reports", "/travel", "/a-page-added-later", "/"];
  for (const p of open) assert.equal(canOpen(["people"], p), true, p);
  for (const p of shut) assert.equal(canOpen(["people"], p), false, p);
});

test("two tools open both, and pages for gem traders stay with the whole system", () => {
  assert.equal(canOpen(["people", "stock"], "/inventory/new"), true);
  assert.equal(canOpen(["people", "stock"], "/leave"), true);
  assert.equal(canOpen(TOOLS.map((t) => t.key), "/inventory/lab-trips"), false);
});

test("a page for gem traders opens only with the tool made for it", () => {
  assert.equal(canOpen(["fair"], "/inventory/booths/x/sell"), true);
  assert.equal(canOpen(["fair"], "/inventory/%62ooths"), true);
  for (const key of TOOLS.map((t) => t.key).filter((k) => k !== "fair")) assert.equal(canOpen([key], "/inventory/booths"), false, key);
  for (const p of ["/inventory/where", "/inventory/lab-trips", "/inventory/marketplace", "/inventory/price-code", "/brokers"]) assert.equal(canOpen(["fair"], p), false, p);
  assert.equal(canOpen(["goods"], "/brokers/buyers"), true);
  assert.equal(canOpen(["necklaces"], "/name-necklaces/list"), true);
  for (const p of ["/inventory", "/sales", "/customers", "/orders", "/api/export/sales"]) assert.equal(canOpen(["necklaces"], p), false, p);
});

test("an address written with encoded letters is the same page", () => {
  assert.equal(canOpen(["stock"], "/inventory/%62ooths"), false);
  assert.equal(canOpen(["stock"], "/inventory/%"), false);
  assert.equal(canOpen(["stock"], "/%69nventory"), true);
});

test("every download follows the part it comes from", () => {
  assert.equal(canOpen(["people"], "/api/export/sales"), false);
  assert.equal(canOpen(["people"], "/api/export/staff?x=1"), true);
  assert.equal(canOpen(["counter"], "/api/export/balance-sheet"), false);
  assert.equal(canOpen(["books"], "/api/export/not-known"), false);
  assert.equal(canOpen(["people"], "/api/notifications/unread-count"), true);
  const every = fs.readdirSync(path.join(APP, "api/export"));
  const all = TOOLS.map((t) => t.key);
  assert.deepEqual(every.filter((e) => !canOpen(all, `/api/export/${e}`)), [], "a download without a place in EXPORTS");
});

test("a list of keys nobody knows opens only what everybody has", () => {
  assert.equal(canOpen(["gone"], "/sales"), false);
  assert.equal(canOpen(["gone"], "/dashboard"), true);
  assert.deepEqual(cleanTools(["stock", "books", "stock", "gone"]), ["books", "stock"]);
});

test("every page named by a tool exists", () => {
  for (const t of TOOLS) for (const p of t.paths) assert.ok(fs.existsSync(path.join(APP, "(app)", p, "page.tsx")), p);
});
