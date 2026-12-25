// Saves the real screens of a running system as plain pages in public/preview/<system>, so people
// can look around a system that is not on a server yet. See README.md in this folder.
//   node scripts/previews/capture.cjs <system>
const { chromium } = require("playwright");
const { createHash } = require("node:crypto");
const { mkdirSync, rmSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const key = process.argv[2];
const systems = require("./screens.cjs");
if (!Object.hasOwn(systems, key ?? "")) throw new Error(`Say which system: ${Object.keys(systems).join(", ")}`);
const system = systems[key];
const root = `/preview/${key}`;
const out = join(__dirname, "../../public", root);
const EXT = { "text/css": "css", "font/woff2": "woff2", "font/woff": "woff", "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/webp": "webp", "image/avif": "avif", "image/x-icon": "ico" };
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const saved = new Map(); // address -> path
const thumbs = {}; // slug -> small picture, for a front page that shows them
function keep(body, type) {
  const ext = EXT[type.split(";")[0].trim()];
  if (!ext) throw new Error(`Unexpected file type ${type}`);
  const path = `${root}/assets/${createHash("sha256").update(body).digest("hex").slice(0, 16)}.${ext}`;
  writeFileSync(join(__dirname, "../../public", path), body);
  return path;
}
async function asset(request, url) {
  if (url.startsWith("data:")) return url;
  if (!saved.has(url)) {
    const res = await request.get(url);
    if (!res.ok()) throw new Error(`${res.status()} ${url}`);
    const type = res.headers()["content-type"] ?? "";
    saved.set(url, keep(type.startsWith("text/css") ? await css(request, await res.text(), url) : await res.body(), type));
  }
  return saved.get(url);
}
async function css(request, text, base) {
  const found = [...new Set([...text.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)].map((m) => m[2]))].filter((u) => u && !u.startsWith("data:") && !u.startsWith("#"));
  for (const u of found) text = text.split(u).join(await asset(request, new URL(u, base).href));
  return text;
}

async function small(tab) {
  const shot = await tab.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 800 } });
  const blank = await tab.context().newPage();
  const made = await blank.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement("canvas"); c.width = 640; c.height = 400;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, 640, 400);
    return c.toDataURL("image/webp", 0.82).split(",")[1];
  }, `data:image/png;base64,${shot.toString("base64")}`);
  await blank.close();
  return keep(Buffer.from(made, "base64"), "image/webp");
}

// Runs in the page: turns what is on screen into a page that needs no JavaScript.
function freeze({ enter }) {
  for (const el of document.querySelectorAll("input, textarea, select")) {
    if (el.type === "hidden" || el.type === "file") { if (el.type === "hidden") el.remove(); continue; }
    if (el.type === "checkbox" || el.type === "radio") el.toggleAttribute("checked", el.checked);
    else if (el.tagName === "SELECT") for (const o of el.options) o.toggleAttribute("selected", o.selected);
    else if (el.tagName === "TEXTAREA") el.textContent = el.value;
    else el.setAttribute("value", el.type === "password" ? "" : el.value);
    el.removeAttribute("autofocus");
  }
  for (const c of document.querySelectorAll("canvas")) {
    const img = document.createElement("img");
    img.src = c.toDataURL(); img.className = c.className; img.style.cssText = c.style.cssText; img.width = c.clientWidth; img.height = c.clientHeight;
    img.alt = c.getAttribute("aria-label") ?? "";
    c.replaceWith(img);
  }
  if (enter) {
    const b = document.querySelector("form button[type=submit], form button:not([type])");
    const a = document.createElement("a");
    a.innerHTML = b.innerHTML; a.className = b.className; a.href = enter;
    const s = getComputedStyle(b);
    a.style.cssText = `display:${s.display === "inline-block" ? "block" : s.display};width:${b.offsetWidth >= b.parentElement.clientWidth * 0.9 ? "100%" : "auto"};box-sizing:border-box;align-items:center;justify-content:center;text-align:center;text-decoration:none;background:${s.background};color:${s.color};padding:${s.padding};border-radius:${s.borderRadius};font:${s.font};min-height:${s.minHeight}`;
    b.replaceWith(a);
  }
  // Where each link really goes is settled once every screen is saved.
  const wanted = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const raw = a.getAttribute("href");
    a.removeAttribute("target"); a.removeAttribute("download"); a.removeAttribute("ping");
    if (raw.startsWith("/preview/") || (raw.startsWith("#") && !raw.startsWith("#/"))) continue;
    a.setAttribute("href", `to:${wanted.push(a.href) - 1}:`);
  }
  for (const f of document.querySelectorAll("form")) { f.removeAttribute("action"); f.removeAttribute("method"); f.setAttribute("novalidate", ""); }
  for (const b of document.querySelectorAll("button")) { b.type = "button"; b.removeAttribute("formaction"); b.removeAttribute("name"); b.removeAttribute("value"); }
  document.querySelectorAll("script, noscript, iframe, template, base, next-route-announcer, nextjs-portal, meta[http-equiv], meta[name^=next], link:not([rel=stylesheet]):not([rel~=icon])").forEach((e) => e.remove());
  for (const el of document.querySelectorAll("*")) for (const { name } of [...el.attributes]) if (/^on|^data-(nextjs|n-)|^nonce$/.test(name)) el.removeAttribute(name);
  for (const s of document.querySelectorAll("style")) if (!s.textContent && s.sheet) s.textContent = [...s.sheet.cssRules].map((r) => r.cssText).join("\n");
  const urls = [];
  for (const img of document.querySelectorAll("img")) { img.setAttribute("src", img.currentSrc || img.src); img.removeAttribute("srcset"); img.removeAttribute("sizes"); urls.push(img.getAttribute("src")); }
  document.querySelectorAll("picture source").forEach((e) => e.remove());
  for (const l of document.querySelectorAll("link[href]")) { l.setAttribute("href", l.href); l.removeAttribute("crossorigin"); l.removeAttribute("integrity"); urls.push(l.href); }
  document.querySelector("title") ?? document.head.append(document.createElement("title"));
  return { html: document.documentElement.outerHTML, urls: [...new Set(urls)].filter((u) => u && !u.startsWith("data:")), wanted };
}

const GROUPS = [...new Set(system.screens.map((s) => s.group))];
const file = (s) => `${root}/${s.slug}.html`;
const list = (here) => GROUPS.map((g) => `<p>${esc(g)}</p><ul>${system.screens.filter((s) => s.group === g).map((s) => `<li><a href="${file(s)}"${s === here ? ' aria-current="page"' : ""}>${esc(s.label)}</a></li>`).join("")}</ul>`).join("");
// The one thing added to each screen: what this is, and a way to every other screen on a phone.
const BAR_CSS = `#pv{all:initial;position:fixed;z-index:2147483647;right:12px;bottom:calc(${system.above ?? 12}px + env(safe-area-inset-bottom));font:500 15px/1.4 system-ui,sans-serif;color:#fff;max-width:calc(100vw - 24px)}
#pv *{all:revert;box-sizing:border-box;font:inherit;color:inherit}
#pv summary{list-style:none;cursor:pointer;min-height:44px;display:flex;align-items:center;gap:8px;padding:8px 16px;border-radius:22px;background:#161616;border:1px solid #6b6b6b;box-shadow:0 4px 18px rgba(0,0,0,.35)}
#pv summary::-webkit-details-marker{display:none}
#pv summary:focus-visible,#pv a:focus-visible{outline:3px solid #ffd479;outline-offset:2px}
#pv nav{position:absolute;right:0;bottom:52px;width:min(300px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#161616;border:1px solid #6b6b6b;border-radius:14px;padding:14px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
#pv p{margin:12px 0 4px;color:#c9c9c9;font-size:13px}#pv p:first-child{margin-top:0;color:#fff;font-size:14px}
#pv ul{list-style:none;margin:0;padding:0}#pv a{display:flex;align-items:center;min-height:44px;padding:4px 10px;border-radius:8px;text-decoration:none}
#pv a:hover{background:#333}#pv a[aria-current]{background:#fff;color:#161616}
a[aria-disabled]{cursor:not-allowed}@media print{#pv{display:none}}`;
const bar = (here) => `<style>${BAR_CSS}${system.css ?? ""}</style><div id="pv"><details><summary>Preview: all screens</summary><nav aria-label="Preview screens"><p>${esc(system.name)} preview. The people, businesses and figures are made up. Buttons do not work and nothing is saved.</p><ul><li><a href="${root}">About this preview</a></li></ul>${list(here)}</nav></details></div>`;

// Without one the browser asks for a file that is not there.
const ICON = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23161616'/%3E%3Ctext x='16' y='23' font-family='sans-serif' font-size='19' font-weight='700' fill='white' text-anchor='middle'%3E${system.name[0]}%3C/text%3E%3C/svg%3E">`;
const cover = () => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">${ICON}<title>${esc(system.name)} preview</title><style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f6f5f2;color:#1b1b1b;font:16px/1.55 system-ui,sans-serif}main{max-width:860px;margin:0 auto;padding:40px 20px 64px}
h1{font-size:32px;line-height:1.2;margin:0 0 12px;text-wrap:balance}main>p{max-width:62ch;margin:0 0 12px}.note{background:#fff;border:1px solid #d9d6ce;border-radius:12px;padding:14px 16px}
h2{font-size:18px;margin:32px 0 10px}ul{list-style:none;margin:0;padding:0;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
li a{display:flex;align-items:center;min-height:52px;padding:10px 16px;background:#fff;border:1px solid #d9d6ce;border-radius:12px;color:inherit;text-decoration:none;font-weight:600}li a:hover{border-color:#1b1b1b}a:focus-visible{outline:3px solid #1b1b1b;outline-offset:2px}
</style></head><body><main><h1>${esc(system.name)}</h1><p>${esc(system.about)}</p><p class="note">This is a preview. You are looking at the system's own screens, filled with made-up people, businesses and figures. You can move between screens, but buttons do not work and nothing is saved.</p>${GROUPS.map((g) => `<h2>${esc(g)}</h2><ul>${system.screens.filter((s) => s.group === g).map((s) => `<li><a href="${file(s)}">${esc(s.label)}</a></li>`).join("")}</ul>`).join("")}</main></body></html>\n`;

const other = (u) => { const found = system.also?.find(([like]) => like.test(u.pathname + u.search + u.hash)); return found && `${root}/${found[1]}.html`; };
const LOOK = { viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", locale: "en-GB", timezoneId: "Asia/Colombo", serviceWorkers: "block" };
const place = (address) => { const u = new URL(address); return u.origin + u.pathname + u.search + (u.hash.startsWith("#/") ? u.hash : ""); };

(async () => {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "assets"), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const problems = [];
  const everyone = {}; // address -> file, for links from one person's screens to a public page
  const done = await Promise.all([...new Set(system.screens.map((s) => s.as))].map(async (name) => {
    const context = await browser.newContext(LOOK);
    const page = await context.newPage();
    if (name) await system.signIn[name](page);
    const kept = name ? await page.evaluate(() => ({ ...sessionStorage })) : {};
    const queue = system.screens.filter((s) => s.as === name).map((s) => ({ ...s, at: new URL(s.url, system.base).href }));
    const mine = Object.fromEntries(queue.map((s) => [place(s.at), file(s)]));
    if (!name) Object.assign(everyone, mine);
    const pages = [];
    const save = async (s) => {
      // A fresh tab, so nothing is left over from the last screen; and where a choice has to be made
      // first (`press`), a copy of this person's browser, so the choice stays out of the other screens.
      const own = s.press ? await browser.newContext({ ...LOOK, storageState: await context.storageState() }) : null;
      const tab = await (own || context).newPage();
      await tab.addInitScript((kept) => { for (const [k, v] of Object.entries(kept)) sessionStorage.setItem(k, v); }, kept);
      const res = await tab.goto(s.at, { waitUntil: "networkidle" });
      if (res && res.status() >= 400) problems.push(`${s.slug}: ${res.status()}`);
      if (s.ready) await tab.locator(s.ready).first().waitFor({ timeout: 15_000 }).catch(() => problems.push(`${s.slug}: never showed ${s.ready}`));
      for (const text of s.press || []) await tab.locator("main").getByRole("button", { name: text }).first().click();
      await tab.waitForLoadState("networkidle");
      // A quiet network is not a finished screen: wait for words on it, and for none of them to be "Loading".
      await tab.waitForFunction(() => { const said = (document.querySelector("main") ?? document.body).innerText; return said.length > 40 && !/\bloading\b/i.test(said); }, null, { timeout: 15_000 }).catch(() => problems.push(`${s.slug}: looks empty or unfinished`));
      await tab.waitForTimeout(300);
      if (system.cover && s.label && system.screens.some((x) => x.slug === s.slug)) thumbs[s.slug] = await small(tab);
      const { html, urls, wanted } = await tab.evaluate(freeze, { enter: s.enter && `${root}/${s.enter}.html` });
      await tab.close();
      await own?.close();
      let text = await css(context.request, html, s.at);
      for (const u of urls) text = text.split(`"${esc(u)}"`).join(`"${await asset(context.request, u)}"`);
      for (const [from, to] of system.say ?? []) text = text.replaceAll(from, to);
      pages.push({ s, text, wanted });
      // Screens behind a link (a tab, one member, one event) are saved too, but not listed in the menu.
      for (const to of wanted.map(place)) if (name && !mine[to] && !everyone[to] && new URL(to).origin === new URL(s.at).origin && system.follow?.test(to)) {
        const u = new URL(to);
        const slug = `${s.group === "A hotel" ? "hotel" : s.group === "A restaurant group" ? "restaurant" : "page"}-${(u.pathname + u.search + u.hash).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}`;
        const next = { group: s.group, as: name, slug, label: s.label, ready: s.ready, press: s.press, at: to };
        mine[to] = file(next);
        queue.push(next);
      }
    };
    let busy = 0;
    await Promise.all([1, 2, 3].map(async () => { while (queue.length || busy) { const s = queue.shift(); if (!s) { await new Promise((r) => setTimeout(r, 100)); continue; } busy++; try { await save(s); } finally { busy--; } } }));
    await context.close();
    return { mine, pages };
  }));
  await browser.close();
  const nowhere = new Set();
  for (const { mine, pages } of done) for (const { s, text, wanted } of pages) {
    const linked = text.replace(/href="to:(\d+):"/g, (_, n) => {
      const u = new URL(wanted[n]);
      const to = mine[place(u.href)] ?? everyone[place(u.href)] ?? other(u);
      if (to) return `href="${to}${u.hash.startsWith("#/") ? "" : u.hash}"`;
      nowhere.add(u.pathname.replace(/\/c[a-z0-9]{20,}/g, "/…") + u.search + u.hash);
      return 'aria-disabled="true" title="Not part of this preview"';
    });
    const page = linked.replace(/<head>/, `<head><meta name="robots" content="noindex">${/<link[^>]+rel="[^"]*icon/.test(linked) ? "" : ICON}`).replace(/<title>.*?<\/title>/s, `<title>${esc(s.label)}: ${esc(system.name)} preview</title>`).replace(/<\/body>\s*<\/html>\s*$/, () => `${bar(s)}</body></html>\n`);
    if (!page.includes('id="pv"') || !page.includes("noindex")) problems.push(`${s.slug}: no preview bar`);
    writeFileSync(join(out, `${s.slug}.html`), `<!DOCTYPE html>${page}`);
  }
  writeFileSync(join(out, "index.html"), system.cover ? require("./cover.cjs")({ system, groups: GROUPS, file, thumbs, find: (like) => [...saved].find(([url]) => like.test(url))[1], icon: ICON, esc }) : cover());
  console.log(`${key}: ${done.reduce((n, d) => n + d.pages.length, 0)} screens saved. Links with no page: ${[...nowhere].sort().join(" ") || "none"}`);
  if (problems.length) { console.log("PROBLEMS\n" + problems.join("\n")); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
