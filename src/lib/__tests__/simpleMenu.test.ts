import { test } from "node:test";
import assert from "node:assert/strict";
import { splitMenu, withSimpleMenu } from "../simpleMenu";

const nav = [
  { href: "/dashboard" },
  { href: "/leave" },
  { href: "/inventory" },
  { href: "https://gemlog.example/", external: true },
  { href: "/travel" },
  { href: "/a-page-added-later" },
];

test("everyday pages and outside links stay, the rest goes under More, in the same order", () => {
  const { main, more } = splitMenu(withSimpleMenu(nav));
  assert.deepEqual(main.map((i) => i.href), ["/dashboard", "/inventory", "https://gemlog.example/"]);
  assert.deepEqual(more.map((i) => i.href), ["/leave", "/travel", "/a-page-added-later"]);
});

test("nothing is lost, and the full menu has no More", () => {
  const { main, more } = splitMenu(withSimpleMenu(nav));
  assert.equal(main.length + more.length, nav.length);
  assert.deepEqual(splitMenu<{ href: string; more?: boolean }>(nav).more, []);
});
