"use client";

import { useEffect, useRef, useState } from "react";
import { HEADING } from "@/components/market/look";

/**
 * The front page's idea (AGENT EDITOR's): one made-up stone and its record. The
 * record stays in view and gets its next line as each step comes past. Every
 * line is one the system really writes (MOVEMENT_LABELS in lib/custodyLabels.ts),
 * so don't add one it doesn't. Without script, or for someone who asked for less
 * motion, the record is simply there, finished.
 */
type Line = { date: string; what: string; where: string; weight?: string };
type Step = { key: string; title: string; text: string; lines: Line[]; alt: string };

const STEPS: Step[] = [
  {
    key: "added",
    title: "You buy a stone",
    text: "Enter it once: photos, weight, colour, origin, treatment and what you paid. From then on it has a number and a record of its own.",
    lines: [{ date: "2 Nov", what: "Added to stock", where: "Colombo branch", weight: "3.41 ct" }],
    alt: "The stone's own page, with its photo, weight, price and where it is now.",
  },
  {
    key: "cutter",
    title: "The cutter makes it smaller",
    text: "It goes out at one weight and comes back at another. GemLog OS writes down both, with the cutter's fee, so you know what the stone has really cost you.",
    lines: [
      { date: "5 Nov", what: "Sent to cutter", where: "Example Cutting", weight: "3.41 ct" },
      { date: "9 Nov", what: "Back from cutter", where: "Colombo branch", weight: "3.12 ct" },
    ],
    alt: "Recutting: the weight sent, the weight that came back and the cutter's fee.",
  },
  {
    key: "lab",
    title: "The lab has it for eight days",
    text: "You can see which lab, since when, and what is late. When the stone comes back, its certificate number stays on its page.",
    lines: [
      { date: "12 Nov", what: "Sent to lab", where: "Example Gem Lab" },
      { date: "20 Nov", what: "Back from lab", where: "Colombo branch" },
    ],
    alt: "Lab trips: which stones are at a lab, and since when.",
  },
  {
    key: "label",
    title: "A label, and it is on sale",
    text: "Print a sticker in your own size. Its QR code opens the stone's page. Then choose who may see the stone: only your shop, other traders, or everyone on GemLog Marketplace.",
    lines: [],
    alt: "Labels with a QR code, shown at their exact size before printing.",
  },
  {
    key: "sold",
    title: "Sold, half paid, then paid",
    text: "The invoice, what the buyer still owes and your accounts all come from the one sale. The stone's record is closed, and you can open it again years later.",
    lines: [{ date: "5 Dec", what: "Sold", where: "Example Buyer", weight: "3.12 ct" }],
    alt: "The sales list: what was sold, the total and what is still to pay.",
  },
];
/** Turn on when public/about holds <key>-computer.webp and <key>-phone.webp for every step. */
const HAS_SCREENS: boolean = false;
/** How many lines the record holds once each step has been reached. */
const UP_TO = STEPS.map((_, i) => STEPS.slice(0, i + 1).reduce((n, s) => n + s.lines.length, 0));
const LINES = STEPS.flatMap((s) => s.lines);

export function StoneLog() {
  const [at, setAt] = useState(STEPS.length - 1);
  const steps = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const place = () => {
      const line = window.innerHeight * 0.62;
      let n = 0;
      steps.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top < line) n = i;
      });
      setAt(n);
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, []);

  const written = UP_TO[at];
  const latest = LINES[Math.max(0, written - 1)];

  return (
    <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-x-16 xl:gap-x-24">
      {/* On a phone the record waits at the end; this bar holds its newest line. */}
      <div aria-hidden="true" className="sticky top-0 z-[2] -mx-4 flex items-center gap-3 border-b border-paper-line bg-paper-field px-4 py-2 sm:-mx-6 sm:px-6 lg:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/market/gem/sapphire-s.webp" alt="" width={40} height={40} className="h-10 w-10" />
        <p className="min-w-0 text-[15px] leading-tight">
          <span className="font-semibold">{latest.what}</span>
          <span className="block text-paper-muted">
            {latest.date}, {latest.where}
          </span>
        </p>
        <p className="ml-auto whitespace-nowrap text-[15px] font-semibold">{at === 0 ? "3.41 ct" : "3.12 ct"}</p>
      </div>

      <div className="mt-10 lg:order-last lg:mt-0">
        {STEPS.map((s, i) => (
          <section
            key={s.key}
            ref={(el) => {
              steps.current[i] = el;
            }}
            className="pb-16 lg:pb-28"
          >
            <h2 className={HEADING}>{s.title}</h2>
            <p className="mt-3 max-w-[56ch] text-lg leading-relaxed text-paper-muted">{s.text}</p>
            {s.key === "cutter" && <Cut />}
            {HAS_SCREENS && (
              <>
                <picture>
                  <source media="(max-width: 639px)" srcSet={`/about/${s.key}-phone.webp`} width={780} height={1600} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/about/${s.key}-computer.webp`} alt={s.alt} width={1600} height={1000} loading="lazy" className="mt-7 h-auto w-[78vw] rounded-xl border border-paper-line shadow-[0_30px_60px_-34px_rgba(11,16,24,.55)] sm:w-full" />
                </picture>
                {i === 0 && <p className="mt-3 text-[15px] text-paper-muted">Real screens, with made-up stock, people and prices.</p>}
              </>
            )}
          </section>
        ))}
      </div>

      <div className="lg:order-first">
        <div className="lg:sticky lg:top-8">
          <Record written={written} />
        </div>
      </div>
    </div>
  );
}

function Record({ written }: { written: number }) {
  return (
    <section aria-label="The finished record of the example stone" className="mb-16 overflow-hidden rounded-2xl bg-paper-field shadow-[0_30px_70px_-40px_rgba(11,16,24,.6)] lg:mb-28">
      <div className="flex items-center gap-4 px-5 py-4 text-white" style={{ background: "radial-gradient(90% 160% at 16% 50%, #2450d8b3, transparent 74%), #080b11" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/market/gem/sapphire-s.webp" alt="" width={72} height={72} className="h-[72px] w-[72px]" />
        <div>
          <p className="font-gem text-2xl leading-tight">LG148</p>
          <p className="text-[15px] leading-snug text-[#c3cddb]">Blue sapphire, oval, heated, Sri Lanka</p>
        </div>
      </div>
      <ol className="px-5 pb-2">
        {LINES.map((l, i) => (
          <li
            key={l.date}
            className={`grid grid-cols-[58px_minmax(0,1fr)_auto] gap-x-3 border-b border-paper-line py-3 transition-[opacity,transform] duration-500 last:border-0 motion-reduce:transition-none ${i < written ? "" : "translate-y-1 opacity-0"}`}
          >
            <span className="text-[15px] text-paper-muted">{l.date}</span>
            <span className="leading-snug">
              <span className="font-semibold">{l.what}</span>
              <span className="block text-[15px] text-paper-muted">{l.where}</span>
            </span>
            <span className={`whitespace-nowrap ${l.what === "Back from cutter" ? "font-semibold text-paper-blue" : ""}`}>{l.weight}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What the wheel took: the one number a gem trader looks for. */
function Cut() {
  return (
    <div className="mt-7 max-w-[640px]">
      <p className="flex flex-wrap items-baseline justify-between gap-x-6 font-gem text-[2.4rem] leading-none sm:text-6xl">
        <span className="text-paper-muted">3.41 ct</span>
        <span className="sr-only">became</span>
        <span className="text-paper-blue">3.12 ct</span>
      </p>
      <div aria-hidden="true" className="mt-4 flex h-3 gap-1">
        <span className="rounded-l-full bg-paper-blue" style={{ width: "91.5%" }} />
        <span className="flex-1 rounded-r-full bg-[#aab6c6]" />
      </div>
      <p className="mt-2 text-right text-[15px] text-paper-muted">0.29 ct cut away</p>
    </div>
  );
}
