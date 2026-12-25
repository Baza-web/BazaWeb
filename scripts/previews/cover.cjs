// The front page of a preview that has `cover` in screens.cjs: an opening, and a picture of every
// screen taken from the saved pages. Plain HTML; nothing in it runs. capture.cjs calls it. To draw
// only this page again, without running the system: node scripts/previews/cover.cjs <system>
const { chromium } = require("playwright");
const { createHash } = require("node:crypto");
const { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const PUBLIC = join(__dirname, "../../public");
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const TYPES = { html: "text/html; charset=utf-8", css: "text/css", webp: "image/webp", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", woff2: "font/woff2", woff: "font/woff" };

module.exports = async (key, system) => {
  const { mark, title, start, wide, phone, night = "#1c1917" } = system.cover;
  const root = `/preview/${key}`;
  const at = (slug) => `${root}/${slug}.html`;
  const keep = (body, ext) => {
    const path = `${root}/assets/${createHash("sha256").update(body).digest("hex").slice(0, 16)}.${ext}`;
    writeFileSync(join(PUBLIC, path), body);
    return path;
  };

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await context.route("**/*", (route) => {
    const file = join(PUBLIC, new URL(route.request().url()).pathname);
    if (!file.startsWith(PUBLIC) || !existsSync(file)) return route.abort();
    return route.fulfill({ body: readFileSync(file), contentType: TYPES[file.split(".").pop()] });
  });
  const picture = async (slug, view, width) => {
    const page = await context.newPage();
    await page.setViewportSize(view);
    await page.goto(`http://preview.local${at(slug)}`);
    await page.addStyleTag({ content: "#pv{display:none!important}" });
    await page.evaluate(() => document.fonts.ready);
    const shot = await page.screenshot();
    const made = await page.evaluate(async ([src, w]) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement("canvas"); c.width = w; c.height = Math.round((img.height * w) / img.width);
      const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/webp", 0.84).split(",")[1];
    }, [`data:image/png;base64,${shot.toString("base64")}`, width]);
    await page.close();
    return keep(Buffer.from(made, "base64"), "webp");
  };
  const desk = { width: 1280, height: 800 }, hand = { width: 390, height: 800 };
  const [big, small, ...thumbs] = await Promise.all([picture(wide, desk, 1280), picture(phone, hand, 390), ...system.screens.map((s) => picture(s.slug, desk, 640))]);
  await browser.close();

  const font = (name) => keep(readFileSync(join(__dirname, "../../src/app/fonts", name)), "woff2");
  const card = (s) => `<li><a href="${at(s.slug)}"><img src="${thumbs[system.screens.indexOf(s)]}" alt="" width="640" height="400" loading="lazy"><span>${esc(s.label)}</span></a></li>`;
  const groups = [...new Set(system.screens.map((s) => s.group))];
  const icon = readFileSync(join(PUBLIC, at(system.screens[0].slug)), "utf8").match(/<link[^>]+rel="[^"]*icon[^>]*>/)[0];
  writeFileSync(join(PUBLIC, root, "index.html"), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="${night}">${icon}<title>${esc(system.name)} preview</title><style>
@font-face{font-family:T;src:url(${font("montserrat-variable.woff2")}) format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:D;src:url(${font("cormorant-garamond-variable.woff2")}) format("woff2");font-weight:300 700;font-display:swap}
:root{color-scheme:light;--g:clamp(18px,4.6vw,64px)}*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:#faf8f5;color:#1c1917;font:450 16px/1.6 T,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1,h2,p,ul{margin:0;padding:0}ul{list-style:none}img{display:block;max-width:100%;height:auto}
h1,h2,.mark{font-family:D,Georgia,serif;text-wrap:balance}
.wrap{max-width:1320px;margin:0 auto;padding-inline:var(--g)}
header{overflow:hidden;color:#fff;background:radial-gradient(60% 80% at 82% 70%,rgb(201 128 31/.42),transparent 72%),${night}}
header .wrap{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(32px,5vw,80px);align-items:center;padding-block:calc(28px + env(safe-area-inset-top)) clamp(44px,6vw,88px)}
.mark{grid-column:1/-1;font-size:28px;font-weight:700;letter-spacing:.05em}.mark b{font-weight:inherit;color:#eab868}
h1{font-size:clamp(46px,6vw,84px);font-weight:600;line-height:.98;letter-spacing:-.02em}
header p{margin-top:20px;max-width:34em;color:#e7e4e1}
.start{display:flex;flex-wrap:wrap;gap:10px;margin-top:28px}
.start a{display:inline-flex;align-items:center;min-height:50px;padding:8px 20px;border:1px solid rgb(255 255 255/.32);border-radius:10px;color:#fff;font-weight:600;text-decoration:none;transition:background .15s,color .15s,border-color .15s}
.start li:first-child a{background:#f3d49e;border-color:#f3d49e;color:#1c1917}.start a:hover{background:#fff;border-color:#fff;color:#1c1917}
.show{position:relative;padding:0 0 9% 0}.show img{box-shadow:0 40px 80px -20px #000}
.wide{width:100%;border-radius:12px}.phone{position:absolute;right:-1%;bottom:0;width:25%;border-radius:clamp(12px,1.5vw,20px)}
main{padding-block:clamp(28px,4vw,52px) 72px}
.note{padding:16px 20px;border:1px solid #f3d49e;border-radius:16px;background:#fdf7ed;color:#5a3217;font-size:15px}
h2{margin:clamp(40px,5vw,68px) 0 18px;font-size:clamp(32px,3.4vw,44px);font-weight:600;line-height:1.08;letter-spacing:-.01em}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:20px}
.grid a{display:block;overflow:hidden;height:100%;border:1px solid #e9e3db;border-radius:16px;background:#fff;color:inherit;font-weight:600;text-decoration:none;box-shadow:0 1px 3px rgb(28 25 23/.05),0 8px 24px -10px rgb(28 25 23/.12);transition:transform .2s,box-shadow .2s,border-color .2s}
.grid a:hover{transform:translateY(-3px);border-color:#dd9a3c;box-shadow:0 18px 34px -14px rgb(166 99 22/.4)}
.grid img{width:100%;border-bottom:1px solid #e9e3db}.grid span{display:flex;align-items:center;min-height:54px;padding:10px 16px;line-height:1.35}
a:focus-visible{outline:3px solid #c9801f;outline-offset:3px}header a:focus-visible{outline-color:#fff}
@media(max-width:820px){header .wrap{grid-template-columns:minmax(0,1fr)}.start a{min-height:52px}}
@media(max-width:560px){.start li{flex:1 1 100%}.start a{width:100%;justify-content:center}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.grid span{min-height:58px;padding:8px 12px;font-size:14.5px}.grid a{border-radius:13px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><header><div class="wrap"><p class="mark" style="margin:0;color:#fff">${mark}</p><div><h1>${esc(title)}</h1><p>${esc(system.about)}</p><ul class="start">${start.map(([label, slug]) => `<li><a href="${at(slug)}">${esc(label)}</a></li>`).join("")}</ul></div><div class="show"><img class="wide" src="${big}" alt="${esc(system.name)} on a computer" width="1280" height="800"><img class="phone" src="${small}" alt="${esc(system.name)} on a phone" width="390" height="800"></div></div></header><main class="wrap"><p class="note">This is a preview. You are looking at the system's own screens, filled with made-up people, businesses and figures. You can move between screens, but buttons do not work and nothing is saved.</p>${groups.map((g) => `<h2>${esc(g)}</h2><ul class="grid">${system.screens.filter((s) => s.group === g).map(card).join("")}</ul>`).join("")}</main></body></html>\n`);

  // Pictures of an earlier front page that no page uses any more.
  const dir = join(PUBLIC, root), texts = readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => readFileSync(join(dir, f), "utf8"));
  const files = readdirSync(join(dir, "assets"));
  texts.push(...files.filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(dir, "assets", f), "utf8")));
  for (const f of files) if (!texts.some((t) => t.includes(f))) unlinkSync(join(dir, "assets", f));
};

if (require.main === module) {
  const key = process.argv[2], systems = require("./screens.cjs");
  if (!systems[key]?.cover) throw new Error(`Say which system: ${Object.keys(systems).filter((k) => systems[k].cover).join(", ")}`);
  module.exports(key, systems[key]).then(() => console.log(`${key}: front page drawn`));
}
