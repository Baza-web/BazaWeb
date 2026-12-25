"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { GEM_FIELDS } from "@/lib/gemField";
import { NOT_STATED } from "@/lib/gemDetails";
import { ON_OFFER, SHOWPIECES } from "./showpieces";
import { TurningGem } from "./TurningGem";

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

/** The first screen: one stone, its name as large as the screen, and the whole page in its colour. */
export function GemStage({ today, children }: { today: number; children: React.ReactNode }) {
  const chosen = useStone(today);
  const offered = Array.from({ length: ON_OFFER }, (_, n) => (today + n) % SHOWPIECES.length);
  const start = GEM_FIELDS[SHOWPIECES[today].hue];
  const stone = SHOWPIECES[chosen];
  const word = stone.word ?? stone.name;
  const line = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      at = null;
      document.documentElement.style.removeProperty("--gem");
      document.documentElement.style.removeProperty("--gem-ink");
    },
    [],
  );

  // As wide as the screen whatever the name's length, but never taller than the space behind the stone.
  useEffect(() => {
    const fit = () => {
      const [text, room] = [line.current, box.current];
      if (!text || !room) return;
      const size = parseFloat(getComputedStyle(text).fontSize);
      const phone = room.clientWidth < 768;
      const widest = (size * room.clientWidth * (phone ? 0.92 : 0.95)) / text.getBoundingClientRect().width;
      room.style.setProperty("--word", `${Math.min(widest, phone ? room.clientWidth * 0.3 : room.clientHeight * 1.02)}px`);
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [word]);

  return (
    <section className="flex flex-col overflow-hidden bg-gem text-gem-ink md:min-h-[min(calc(100svh-64px),960px)]">
      {/* The day's colour is there before any script runs; a choice sets it on the page itself and wins. */}
      <style>{`:root{--gem:${start.field};--gem-ink:${start.ink}}`}</style>
      <div ref={box} className="relative grid h-[min(100vw,48svh)] place-items-center md:h-auto md:min-h-[300px] md:flex-1">
        <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[3%] text-center font-caslon leading-[0.85] tracking-[-0.02em] md:top-1/2 md:-translate-y-[58%]" style={{ fontSize: "var(--word, 21vw)" }}>
          <span ref={line} className="whitespace-nowrap">{word}</span>
        </p>
        <TurningGem key={stone.key} still={photo(stone.key)} turning={`/market/gem/${stone.key}-turn.webp`} small={`/market/gem/${stone.key}-s.webp`} alt={`A cut ${stone.name.toLowerCase()}`} first={chosen === today} className="relative mt-[13vw] aspect-square w-[min(80vw,42svh)] md:mt-6 md:w-[min(48svh,44vw,560px)]" />
      </div>
      <div className="relative z-[1] order-3 md:order-none">{children}</div>
      <div role="group" aria-label="Choose the colour of the page" className="relative z-[1] flex overflow-x-auto px-3 [scrollbar-width:none] md:grid md:grid-cols-7 md:border-t md:border-[color-mix(in_srgb,var(--gem-ink)_32%,transparent)] md:px-0">
        {offered.map((i) => {
          const s = SHOWPIECES[i];
          return (
          <button
            key={s.key}
            type="button"
            aria-pressed={i === chosen}
            onClick={() => wear(i)}
            onPointerEnter={() => void (new Image().src = photo(s.key))}
            className={`group flex min-w-[82px] shrink-0 flex-col items-center gap-1 whitespace-nowrap px-1.5 pb-3 pt-2 text-[13px] font-medium outline-offset-[-3px] md:flex-row md:justify-center md:gap-2.5 md:py-3 md:text-[15px] ${i === chosen ? "shadow-[inset_0_-3px] md:shadow-[inset_0_4px]" : ""}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/market/gem/${s.key}-s.webp`} alt="" width={44} height={44} className="h-11 w-11 transition-transform duration-300 group-hover:rotate-[8deg] group-hover:scale-110" />
            <span className="md:hidden xl:inline">{s.word ?? s.name}</span>
          </button>
          );
        })}
      </div>
    </section>
  );
}

/** What every loose stone on the marketplace says about itself, shown on the stone chosen above. */
export function SampleLabel({ today }: { today: number }) {
  const stone = SHOWPIECES[useStone(today)];
  const { label } = stone;
  const rows: [string, string | null][] = [["Weight", label.weight], ["Cut", label.cut], ["Treatment", label.treatment], ["Origin", label.origin], ["Report", label.report]];
  return (
    <div className="grid items-center gap-x-16 gap-y-8 md:grid-cols-2 lg:gap-x-24">
      <div className="grid aspect-square place-items-center overflow-hidden rounded-3xl bg-gem lg:aspect-[5/4]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={stone.key} src={photo(stone.key)} alt="" width={1000} height={1000} loading="lazy" className="w-[88%] drop-shadow-[0_28px_26px_rgba(0,0,0,.28)] lg:w-[72%]" />
      </div>
      <div className="min-w-0">
        <h2 className="font-caslon text-[2.6rem] leading-none tracking-[-0.015em] sm:text-6xl">Nothing left unsaid</h2>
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
