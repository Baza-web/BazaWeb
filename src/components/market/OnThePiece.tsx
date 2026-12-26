"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type AnchorHTMLAttributes, type ReactNode } from "react";
import type { Lettering } from "@/lib/lettering";
import { LONGEST_LETTERING, letteringWords } from "@/lib/nameNecklace";
import { FINISHES, type Finish } from "@/lib/plating";
import { DesignTile } from "./DesignTile";
import { drawLettering } from "./letteringAction";
import { FIELD, SECONDARY } from "./look";
import { MetalShine, Swatches } from "./Swatches";

/** One of the choices of a silver piece: its name in the shop, what it looks like, and its price where they differ. */
export type PlatedChoice = { value: string; finish: Finish; note?: string };
type Wish = { text: string; design: number | null; plated: PlatedChoice | null };
const Wished = createContext<{ wish: Wish; add: (part: Partial<Wish>) => void } | null>(null);

/** Around the boxes and buttons of a piece, so that the buttons take along what was chosen, and the letters show in its colour. */
export function WishScope({ plated = null, children }: { plated?: PlatedChoice | null; children: ReactNode }) {
  const [wish, setWish] = useState<Wish>({ text: "", design: null, plated });
  return <Wished.Provider value={{ wish, add: (part) => setWish((was) => ({ ...was, ...part })) }}>{children}</Wished.Provider>;
}

/** Plain silver or plated. In the order form it is the choice that is ordered. */
export function Plating({ choices }: { choices: PlatedChoice[] }) {
  const scope = useContext(Wished);
  return <Swatches name="choice" options={choices} chosen={scope?.wish.plated?.value ?? ""} onChoose={(value) => scope?.add({ plated: choices.find((c) => c.value === value) ?? null })} />;
}

/** A link to the order page, or to WhatsApp, with what was chosen. The same as any other link where nothing is. */
export function WishLink({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const wish = useContext(Wished)?.wish;
  const text = wish?.text.trim();
  let to = href;
  if (wish && (text || wish.plated)) {
    if (href.startsWith("https://wa.me/")) {
      if (wish.plated && wish.plated.finish !== "SILVER") to += encodeURIComponent(` In ${FINISHES[wish.plated.finish].words}.`);
      if (text) to += encodeURIComponent(` On it: ${letteringWords(text, wish.design)}.`);
    } else {
      const along = new URLSearchParams({ ...(wish.plated ? { choice: wish.plated.value } : {}), ...(text ? { lettering: text } : {}), ...(text && wish.design ? { design: String(wish.design) } : {}) });
      to += `${href.includes("?") ? "&" : "?"}${along}`;
    }
  }
  return href.startsWith("/") ? <Link href={to} prefetch={false} {...rest} /> : <a href={to} {...rest} />;
}

/**
 * The small version of "See your name as a necklace" for one piece: one box to
 * type in, and once something is typed, the letters in silver and the designs
 * in one row. In the order form its boxes go along with the order.
 */
export function OnThePiece({ initial, chosen }: { initial?: Lettering; chosen?: number }) {
  const scope = useContext(Wished);
  const [typed, setTyped] = useState(initial?.text ?? "");
  const [drawn, setDrawn] = useState<Lettering>(initial ?? { text: "", designs: [], problem: null });
  const [number, setNumber] = useState(chosen ?? 1);
  const [drawing, start] = useTransition();
  const design = drawn.designs.find((d) => d.number === number) ?? drawn.designs[0];
  const old = typed.trim() !== drawn.text;

  // The chosen design is in sight, also when it came along from the piece's page.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tile = row.current?.querySelector("input:checked")?.closest("label");
    if (row.current && tile) row.current.scrollLeft = tile.offsetLeft - row.current.offsetLeft - 4;
  }, [drawn]);

  function type(text: string) {
    setTyped(text);
    scope?.add({ text, design: null });
  }
  function choose(next: number) {
    setNumber(next);
    scope?.add({ text: drawn.text, design: next });
  }
  function show() {
    if (!typed.trim() || drawing) return;
    start(async () => {
      const made = await drawLettering(typed).catch((): Lettering => ({ text: typed.trim(), designs: [], problem: "That didn't go through. Check your connection and try again." }));
      setDrawn(made);
      setTyped(made.text);
      const first = made.designs.find((d) => d.number === number) ?? made.designs[0];
      if (first) setNumber(first.number);
      scope?.add({ text: made.text, design: first?.number ?? null });
    });
  }

  return (
    <div className="min-w-0 rounded-2xl border border-paper-line p-4">
      <label htmlFor="lettering" className="mb-1.5 block text-[15px] font-bold">
        Your name or letters on it <span className="font-normal text-paper-muted">(if you like)</span>
      </label>
      <div className="flex gap-2">
        <input
          id="lettering"
          name="lettering"
          value={typed}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            show();
          }}
          maxLength={LONGEST_LETTERING}
          autoComplete="off"
          enterKeyHint="done"
          aria-describedby="lettering-help"
          className={`${FIELD} min-w-0 flex-1`}
        />
        <button type="button" onClick={show} disabled={drawing} className={`${SECONDARY} shrink-0 disabled:cursor-wait disabled:opacity-60`}>{drawing ? "Drawing…" : "Show it"}</button>
      </div>
      {design && (
        <div className={old || drawing ? "opacity-40" : undefined}>
          <svg viewBox={`-20 -20 ${design.width + 40} ${design.height + 40}`} role="img" aria-label={`${drawn.text} in design ${design.number}`} className="mx-auto mt-4 h-20 w-full">
            <MetalShine id="lettering-silver" finish={scope?.wish.plated?.finish ?? "SILVER"} />
            <path d={design.path} fill="url(#lettering-silver)" fillRule="evenodd" />
          </svg>
          <fieldset className="mt-3 min-w-0">
            <legend className="mb-2 text-[15px] text-paper-muted">Design {design.number}. Swipe to see all {drawn.designs.length}.</legend>
            <div ref={row} className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 py-1">
              {drawn.designs.map((d) => (
                <DesignTile key={d.number} design={d} name="design" checked={d.number === design.number} disabled={old} onChoose={() => choose(d.number)} className="h-16 w-24 shrink-0 snap-start px-2.5 pb-1.5 pt-5" />
              ))}
            </div>
          </fieldset>
        </div>
      )}
      <p id="lettering-help" role="status" className={`mt-2 text-[14px] leading-snug ${drawn.problem ? "font-semibold text-paper-red" : "text-paper-muted"}`}>
        {drawn.problem ?? (design ? "This shows the style of the letters. The shop makes them to fit this piece." : "See it in 12 designs. The shop gets it with your order.")}
      </p>
    </div>
  );
}
