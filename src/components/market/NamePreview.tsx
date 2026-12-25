"use client";

import { useState } from "react";
import { WhatsappLogo } from "@/components/icons";
import type { NecklaceDesign } from "@/lib/nameNecklace";
import { PRIMARY } from "./look";

type Drawn = Pick<NecklaceDesign, "number" | "fontName" | "path" | "width" | "height">;

/** The outermost points of the name, where the chain holds it. */
function ends(path: string): [[number, number], [number, number]] {
  const points = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  const right = Math.max(...points.map((p) => p[0]));
  const top = (near: (x: number) => boolean) => points.filter((p) => near(p[0])).reduce((a, b) => (b[1] < a[1] ? b : a));
  return [top((x) => x < right * 0.03), top((x) => x > right * 0.97)];
}

/** The name in silver, hanging on its chain, and the designs to choose from. The numbers are the workshop's own (src/lib/nameNecklaceOutlines.ts). */
export function NamePreview({ name, designs, whatsappNumber, shopName }: { /** Empty while only a sample is shown. */ name: string; designs: Drawn[]; whatsappNumber: string; shopName: string }) {
  const [number, setNumber] = useState(designs[0].number);
  const design = designs.find((d) => d.number === number) ?? designs[0];
  const scale = Math.min(1000 / design.width, 330 / design.height);
  const x = (1600 - design.width * scale) / 2;
  const y = 480 - (design.height * scale) / 2;
  const [left, right] = ends(design.path).map(([px, py]) => [x + px * scale, y + py * scale]);
  const message = `Hi ${shopName}, I would like a name necklace. Name: ${name}. Design ${design.number}.`;
  return (
    <div className="min-w-0">
      <svg viewBox="0 0 1600 720" role="img" aria-label={`${name || "A sample name"} as a necklace, design ${design.number}`} className="w-full">
        <defs>
          <linearGradient id="silver" x1="0" y1="0" x2="0.25" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".34" stopColor="#c3ccd8" />
            <stop offset=".5" stopColor="#7f8a99" />
            <stop offset=".62" stopColor="#f4f7fb" />
            <stop offset="1" stopColor="#97a2b1" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="#c9d2de" strokeLinecap="round">
          <path d={`M${left[0]} ${left[1]}C${left[0] - 130} ${left[1] - 60} 190 180 130 -20`} strokeWidth="9" strokeDasharray="0 14" />
          <path d={`M${right[0]} ${right[1]}C${right[0] + 130} ${right[1] - 60} 1410 180 1470 -20`} strokeWidth="9" strokeDasharray="0 14" />
          {[left, right].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy - 6} r="13" strokeWidth="6" />)}
        </g>
        <path d={design.path} transform={`translate(${x} ${y}) scale(${scale})`} fill="url(#silver)" fillRule="evenodd" className="drop-shadow-[0_18px_22px_rgba(0,0,0,.7)]" />
      </svg>
      <fieldset className="mt-2">
        <legend className="mb-3 text-[15px] text-paper-muted">Choose a design</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {designs.map((d) => (
            <label key={d.number} className="relative flex h-[74px] cursor-pointer items-center justify-center rounded-lg border border-paper-line bg-paper-field px-3 pb-2 pt-5 has-[:checked]:border-gem has-[:checked]:ring-1 has-[:checked]:ring-gem has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-paper-blue hover:border-gem">
              <input type="radio" name="necklace-design" value={d.number} checked={d.number === design.number} onChange={() => setNumber(d.number)} aria-label={`Design ${d.number}, ${d.fontName}`} className="sr-only" />
              <span aria-hidden="true" className="absolute left-2 top-1 text-[13px] tabular-nums text-paper-muted">{d.number}</span>
              <svg aria-hidden="true" viewBox={`0 0 ${d.width} ${d.height}`} className="h-full w-full fill-paper-ink"><path d={d.path} fillRule="evenodd" /></svg>
            </label>
          ))}
        </div>
      </fieldset>
      {name && (
        <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className={`${PRIMARY} mt-6 w-full sm:w-auto`}>
          <WhatsappLogo size={20} aria-hidden="true" />
          Ask for design {design.number}
        </a>
      )}
    </div>
  );
}
