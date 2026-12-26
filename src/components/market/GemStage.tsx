"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { GEM_FIELDS } from "@/lib/gemField";
import { NOT_STATED } from "@/lib/gemDetails";
import { ON_OFFER, SHOWPIECES } from "./showpieces";
import { TurningGem } from "./TurningGem";
import { TITLE } from "./look";

/** Which stone the visitor chose for the front page; null until then, and it wears the stone of the day. The sample label further down follows. */
let at: number | null = null;
const watchers = new Set<() => void>();
const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};
function wear(next: number) {
  at = next;
  const { field, ink } = GEM_FIELDS[SHOWPIECES[next].hue];
  // On the page itself, so the bar above, the bands below and the footer change with it.
  document.documentElement.style.setProperty("--gem", field);
  document.documentElement.style.setProperty("--gem-ink", ink);
  watchers.forEach((f) => f());
}
const useStone = (today: number) => useSyncExternalStore(watch, () => at ?? today, () => today);

const photo = (key: string) => `/market/gem/${key}.webp`;

/**
 * The first screen: light comes in, meets the stone of the day and leaves it as
 * seven rays, one to each stone a visitor can choose. The idea is the one of the
 * group's own website (sites/aura), with a real cut stone where that has a crystal.
 */
export function GemStage({ today, children }: { today: number; children: React.ReactNode }) {
  const chosen = useStone(today);
  const offered = Array.from({ length: ON_OFFER }, (_, n) => (today + n) % SHOWPIECES.length);
  const start = GEM_FIELDS[SHOWPIECES[today].hue];
  const stone = SHOWPIECES[chosen];
  const stage = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const ends = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState(-1);
  const [resting, setResting] = useState(false);

  useEffect(
    () => () => {
      at = null;
      document.documentElement.style.removeProperty("--gem");
      document.documentElement.style.removeProperty("--gem-ink");
    },
    [],
  );

  return (
    <section ref={stage} className="relative overflow-hidden bg-paper-page">
      {/* The day's colour is there before any script runs; a choice sets it on the page itself and wins. */}
      <style>{`:root{--gem:${start.field};--gem-ink:${start.ink}}`}</style>
      <Beam stage={stage} gem={box} ends={ends} colours={offered.map((i) => GEM_FIELDS[SHOWPIECES[i].hue].field)} lit={hot >= 0 ? hot : offered.indexOf(chosen)} resting={resting} />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:grid lg:min-h-[min(calc(100svh-196px),820px)] lg:grid-cols-[minmax(0,1fr)_230px]">
        <div className="pt-9 sm:pt-14 lg:col-start-1 lg:row-start-1 lg:max-w-[720px] lg:pt-[clamp(28px,6vh,84px)]">{children}</div>
        <div ref={box} className="relative mx-auto mt-5 aspect-square w-[min(68vw,320px)] lg:absolute lg:bottom-[5%] lg:left-[52%] lg:mt-0 lg:w-[min(44vh,390px)] lg:-translate-x-1/2">
          <TurningGem key={stone.key} still={photo(stone.key)} turning={`/market/gem/${stone.key}-turn.webp`} small={`/market/gem/${stone.key}-s.webp`} alt={`A cut ${stone.name.toLowerCase()}`} first={chosen === today} resting={resting} className="h-full w-full" />
        </div>
        <div ref={ends} role="group" aria-label="Choose the colour of the page" className="mt-16 grid grid-cols-7 pb-3 lg:col-start-2 lg:row-start-1 lg:mt-0 lg:flex lg:flex-col lg:justify-between lg:py-[clamp(12px,3.5vh,48px)]">
          {offered.map((i, n) => {
            const s = SHOWPIECES[i];
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={i === chosen}
                onClick={() => wear(i)}
                onPointerEnter={(e) => {
                  void (new Image().src = photo(s.key));
                  if (e.pointerType === "mouse") setHot(n);
                }}
                onPointerLeave={() => setHot(-1)}
                onFocus={() => setHot(n)}
                onBlur={() => setHot(-1)}
                style={{ "--c": GEM_FIELDS[s.hue].field } as CSSProperties}
                className="group relative flex min-h-[56px] min-w-0 flex-col items-center gap-1 rounded-lg text-left lg:flex-row lg:gap-3 lg:pl-5"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/market/gem/${s.key}-s.webp`} alt="" width={44} height={44} className={`h-10 w-10 transition-transform duration-300 group-hover:rotate-[8deg] group-hover:scale-110 lg:h-11 lg:w-11 ${i === chosen ? "scale-110" : ""}`} />
                <span className={`font-gem hidden text-[1.15rem] leading-tight transition-colors group-hover:text-[var(--c)] lg:inline ${i === chosen ? "text-[var(--c)]" : ""}`}>
                  {s.word ?? s.name}
                  {n === 0 && <span className="block text-[13px] font-normal tracking-normal text-paper-muted">Stone of the day</span>}
                </span>
                <span aria-hidden="true" className={`h-1 w-6 rounded-full bg-[var(--c)] transition-opacity lg:hidden ${i === chosen ? "" : "opacity-0"}`} />
                <span className="sr-only lg:hidden">{s.word ?? s.name}</span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="font-gem pb-6 text-center text-xl text-gem lg:hidden">{stone.word ?? stone.name}</p>
      </div>
      <button type="button" onClick={() => setResting((r) => !r)} className="absolute bottom-3 left-4 hidden min-h-[44px] text-[14px] text-paper-muted underline decoration-[#ffffff40] underline-offset-4 hover:text-paper-ink motion-safe:lg:inline-flex lg:items-center xl:left-[max(24px,calc((100%-1232px)/2))]">
        {resting ? "Start movement" : "Stop movement"}
      </button>
    </section>
  );
}

/** The light behind the stone, drawn on a canvas. It stands still for people who asked for less motion, and rests when out of sight. */
function Beam({ stage, gem, ends, colours, lit, resting }: { stage: React.RefObject<HTMLElement | null>; gem: React.RefObject<HTMLDivElement | null>; ends: React.RefObject<HTMLDivElement | null>; colours: string[]; lit: number; resting: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ lit, resting, wake: () => {} });
  const list = colours.join();

  useEffect(() => {
    now.current.lit = lit;
    now.current.resting = resting;
    now.current.wake();
  }, [lit, resting]);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    const [room, stone, list_] = [stage.current, gem.current, ends.current];
    if (!el || !g || !room || !stone || !list_) return;
    const state = now.current;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const rgb = list.split(",").map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join());
    const heat = rgb.map((_, i) => (i === state.lit ? 1 : 0));
    let w = 0;
    let h = 0;
    let wide = true;
    let core = { x: 0, y: 0, r: 0 };
    let rays: { x: number; y: number; ink: CanvasGradient }[] = [];
    let t = 6;
    let last = 0;
    let frame = 0;
    let seen = true;

    const size = () => {
      const o = room.getBoundingClientRect();
      const s = stone.getBoundingClientRect();
      const d = Math.min(window.devicePixelRatio || 1, 2);
      wide = window.matchMedia("(min-width: 1024px)").matches;
      [w, h] = [o.width, o.height];
      el.width = w * d;
      el.height = h * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      core = { x: s.left - o.left + s.width / 2, y: s.top - o.top + s.height / 2, r: s.width / 2 };
      rays = [...list_.children].map((c, i) => {
        const r = c.getBoundingClientRect();
        const x = wide ? r.left - o.left + 6 : r.left - o.left + r.width / 2;
        const y = wide ? r.top - o.top + r.height / 2 : r.top - o.top - 4;
        const ink = g.createLinearGradient(core.x, core.y, x, y);
        ink.addColorStop(0.1, "rgba(255,255,255,.95)");
        ink.addColorStop(0.36, `rgba(${rgb[i]},.95)`);
        ink.addColorStop(1, `rgba(${rgb[i]},.8)`);
        return { x, y, ink };
      });
    };
    const path = (i: number, k: number) => {
      const { x: tx, y: ty } = rays[i];
      const away = i - (rays.length - 1) / 2;
      const x = core.x + (wide ? core.r * 0.3 : away * core.r * 0.09);
      const y = core.y + (wide ? away * core.r * 0.09 : core.r * 0.3);
      const [dx, dy] = [tx - x, ty - y];
      const sway = Math.sin(t * 0.5 + i * 1.3 + k * 0.55) * 6 + k * (wide ? 5 : 2.5);
      return wide ? [x, y, x + dx * 0.5, y + sway * 1.6, tx - dx * 0.42, ty + sway, tx, ty] : [x, y, x + dx * 0.1 + sway, y + dy * 0.5, tx + sway, ty - dy * 0.55, tx, ty];
    };
    const spot = (p: number[], u: number) => {
      const v = 1 - u;
      const [a, b, c, d] = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
      return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]];
    };
    const draw = () => {
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = "lighter";
      g.lineCap = "round";
      g.globalAlpha = 1;
      for (const [thick, strength] of [[34, 0.035], [15, 0.075], [5, 0.22], [2, 0.95]]) {
        const f = g.createLinearGradient(0, 0, core.x, 0);
        f.addColorStop(0, "rgba(200,220,255,0)");
        f.addColorStop(0.55, `rgba(215,230,255,${strength * 0.6})`);
        f.addColorStop(1, `rgba(255,255,255,${strength})`);
        g.strokeStyle = f;
        g.lineWidth = thick;
        g.beginPath();
        g.moveTo(0, core.y);
        g.lineTo(core.x, core.y);
        g.stroke();
      }
      const own = rgb[Math.max(0, state.lit)];
      const halo = g.createRadialGradient(core.x, core.y, 0, core.x, core.y, core.r * 2.3);
      for (const [stop, strength] of [[0, 0.5], [0.35, 0.24], [0.68, 0.07], [1, 0]]) halo.addColorStop(stop, `rgba(${own},${strength})`);
      g.fillStyle = halo;
      g.fillRect(core.x - core.r * 2.3, core.y - core.r * 2.3, core.r * 4.6, core.r * 4.6);
      const strands = wide ? 5 : 2;
      rays.forEach((r, i) => {
        heat[i] += ((state.lit === i ? 1 : 0) - heat[i]) * 0.12;
        const dim = 0.7 + 0.3 * heat[i];
        g.strokeStyle = r.ink;
        const line = (k: number, alpha: number, thick: number) => {
          const p = path(i, k);
          g.globalAlpha = alpha;
          g.lineWidth = thick;
          g.beginPath();
          g.moveTo(p[0], p[1]);
          g.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
          g.stroke();
        };
        line(0, 0.05 * dim + 0.1 * heat[i], 22);
        for (let k = -strands; k <= strands; k++) line(k, k ? (0.3 - 0.035 * Math.abs(k)) * dim + 0.2 * heat[i] : 0.95 * dim, k ? 0.8 : 1.8 + 1.2 * heat[i]);
        for (let j = 0; j < 3; j++) {
          const u0 = (t * 0.085 + j / 3 + i * 0.137) % 1;
          const p = path(i, (j - 1) * strands * 0.6);
          for (let q = 0; q < 9; q++) {
            const u = u0 - q * 0.0085;
            if (u < 0) break;
            const [x, y] = spot(p, u);
            g.globalAlpha = (1 - q / 9) * 0.9 * dim;
            g.fillStyle = q < 2 ? "#fff" : `rgb(${rgb[i]})`;
            g.beginPath();
            g.arc(x, y, 1.9 - q * 0.13, 0, 7);
            g.fill();
          }
        }
      });
      g.globalAlpha = 1;
    };
    const run = () => {
      if (!frame && seen && !state.resting && !document.hidden && !calm.matches) frame = requestAnimationFrame(go);
    };
    const go = (time: number) => {
      frame = 0;
      if (!last || time - last > 100) last = time - 16;
      t += (time - last) / 1000;
      last = time;
      draw();
      run();
    };
    const again = () => {
      size();
      draw();
      run();
    };
    state.wake = () => {
      if (calm.matches || state.resting) heat.forEach((_, i) => (heat[i] = i === state.lit ? 1 : 0));
      draw();
      run();
    };
    again();
    const shape = new ResizeObserver(again);
    shape.observe(room);
    void document.fonts?.ready.then(again);
    const sight = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      run();
    });
    sight.observe(room);
    document.addEventListener("visibilitychange", run);
    return () => {
      state.wake = () => {};
      cancelAnimationFrame(frame);
      shape.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", run);
      seen = false;
    };
  }, [stage, gem, ends, list]);

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}

/** What every loose stone on the marketplace says about itself, shown on the stone chosen above. */
export function SampleLabel({ today }: { today: number }) {
  const stone = SHOWPIECES[useStone(today)];
  const { label } = stone;
  const rows: [string, string | null][] = [["Weight", label.weight], ["Cut", label.cut], ["Treatment", label.treatment], ["Origin", label.origin], ["Report", label.report]];
  return (
    <div className="grid items-center gap-x-16 gap-y-8 md:grid-cols-2 lg:gap-x-24">
      <div className="gem-tile grid aspect-square place-items-center overflow-hidden rounded-2xl lg:aspect-[5/4]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={stone.key} src={photo(stone.key)} alt="" width={1000} height={1000} loading="lazy" className="w-[88%] drop-shadow-[0_28px_26px_rgba(0,0,0,.28)] lg:w-[72%]" />
      </div>
      <div className="min-w-0">
        <h2 className={TITLE}>Nothing left unsaid</h2>
        <p className="mt-4 max-w-lg text-lg leading-relaxed text-paper-muted">Every loose stone carries the same label. A treatment shows in red, and so does silence about one.</p>
        <dl className="mt-7 border-t-2 border-paper-ink text-[17px]">
          {rows.map(([name, value]) => (
            <div key={name} className="flex items-baseline justify-between gap-6 border-b border-paper-line py-3">
              <dt className="text-paper-muted">{name}</dt>
              <dd className={`text-right font-semibold ${name === "Treatment" && value !== "Unheated" && value !== "Untreated" ? "text-paper-red" : ""}`}>{value ?? NOT_STATED}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[15px] leading-relaxed text-paper-muted">A sample label, not a piece for sale. {stone.fact}</p>
      </div>
    </div>
  );
}
