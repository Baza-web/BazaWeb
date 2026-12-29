"use client";

import { useState } from "react";
import { WhatsappLogo } from "@/components/icons";
import type { DrawnDesign } from "@/lib/nameNecklace";
import { ALL_FINISHES, FINISHES, type Finish } from "@/lib/plating";
import { DesignTile } from "./DesignTile";
import { MetalShine, Swatches } from "./Swatches";
import { PRIMARY } from "./look";

/** The outermost points of the name, where the chain holds it. */
function ends(path: string): [[number, number], [number, number]] {
  const points = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  const right = Math.max(...points.map((p) => p[0]));
  const top = (near: (x: number) => boolean) => points.filter((p) => near(p[0])).reduce((a, b) => (b[1] < a[1] ? b : a));
  return [top((x) => x < right * 0.03), top((x) => x > right * 0.97)];
}

/** The name in silver or a plated colour, hanging on its chain, and the designs to choose from. The numbers are the workshop's own (src/lib/nameNecklaceOutlines.ts). */
export function NamePreview({ name, designs, whatsappNumber, shopName }: { /** Empty while only a sample is shown. */ name: string; designs: DrawnDesign[]; whatsappNumber: string; shopName: string }) {
  const [number, setNumber] = useState(designs[0].number);
  const [finish, setFinish] = useState<Finish>("SILVER");
  const design = designs.find((d) => d.number === number) ?? designs[0];
  const scale = Math.min(1000 / design.width, 330 / design.height);
  const x = (1600 - design.width * scale) / 2;
  const y = 480 - (design.height * scale) / 2;
  const [left, right] = ends(design.path).map(([px, py]) => [x + px * scale, y + py * scale]);
  const message = `Hi ${shopName}, I would like a name necklace. Name: ${name}. Design ${design.number}.${finish === "SILVER" ? "" : ` In ${FINISHES[finish].words}.`}`;
  return (
    <div className="min-w-0">
      <svg viewBox="0 0 1600 720" role="img" aria-label={`${name || "A sample name"} as a necklace, design ${design.number}`} className="w-full">
        <MetalShine id="silver" finish={finish} />
        <g fill="none" stroke="#c9d2de" strokeLinecap="round">
          <path d={`M${left[0]} ${left[1]}C${left[0] - 130} ${left[1] - 60} 190 180 130 -20`} strokeWidth="9" strokeDasharray="0 14" />
          <path d={`M${right[0]} ${right[1]}C${right[0] + 130} ${right[1] - 60} 1410 180 1470 -20`} strokeWidth="9" strokeDasharray="0 14" />
          {[left, right].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy - 6} r="13" strokeWidth="6" />)}
        </g>
        <path d={design.path} transform={`translate(${x} ${y}) scale(${scale})`} fill="url(#silver)" fillRule="evenodd" className="drop-shadow-[0_18px_22px_rgba(0,0,0,.7)]" />
      </svg>
      <div className="mb-6 mt-2 max-w-md">
        <Swatches name="necklace-finish" options={ALL_FINISHES.map((f) => ({ finish: f, value: f }))} chosen={finish} onChoose={(f) => setFinish(f as Finish)} />
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-3 text-[15px] text-paper-muted">Choose a design</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {designs.map((d) => (
            <DesignTile key={d.number} design={d} name="necklace-design" checked={d.number === design.number} onChoose={() => setNumber(d.number)} className="h-[74px] px-3 pb-2 pt-5" />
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
