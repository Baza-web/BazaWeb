import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { NAV_SECTIONS, groupMenu } from "../navSections";

const all = NAV_SECTIONS.flatMap((s) => [...s.items]) as string[];

test("every page in the menu has exactly one section, and no section names a page that is gone", () => {
  assert.equal(new Set(all).size, all.length);
  const layout = fs.readFileSync("src/app/(app)/layout.tsx", "utf8").replace(/const tabs = [\s\S]*?<SellerBar/, ""); // a seller's tabs at the marketplace are not the menu
  const pages = new Set([...layout.matchAll(/href: "(\/[^"]+)"/g)].map((m) => m[1]));
  const keys = [...layout.matchAll(/_NAV_KEY = "([^"]+)"/g)].map((m) => m[1]);
  const systems = [...fs.readFileSync("src/lib/saasSystems.ts", "utf8").matchAll(/key: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(pages.size > 30 && keys.length === 2 && systems.length === 11);
  pages.delete("/dashboard");
  assert.deepEqual([...pages, ...keys, ...systems].sort(), [...all].sort());
});

test("nothing is lost: a page no section knows is still shown", () => {
  const items = [{ href: "/new-page" }, { href: "/sales" }, { href: "/dashboard" }, { href: "https://x.example", key: "external:gemlog-os" }];
  const { top, sections, loose } = groupMenu(items);
  assert.deepEqual(top.map((i) => i.href), ["/dashboard"]);
  assert.deepEqual(sections.map((s) => s.id), ["certificates", "sales"]);
  assert.deepEqual(loose.map((i) => i.href), ["/new-page"]);
});

test("the order the business chose is kept inside a section", () => {
  const order = (hrefs: string[]) => groupMenu(hrefs.map((href) => ({ href }))).sections[0].items.map((i) => i.href);
  assert.deepEqual(order(["/customers", "/sales"]), ["/customers", "/sales"]);
  assert.deepEqual(order(["/sales", "/customers"]), ["/sales", "/customers"]);
});
