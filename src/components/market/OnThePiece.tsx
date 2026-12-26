"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type AnchorHTMLAttributes, type ReactNode } from "react";
import type { Lettering } from "@/lib/lettering";
import { LONGEST_LETTERING, letteringWords } from "@/lib/nameNecklace";
import { DesignTile, SilverShine } from "./DesignTile";
import { drawLettering } from "./letteringAction";
import { FIELD, SECONDARY } from "./look";

type Wish = { text: string; design: number | null };
const Wished = createContext<{ wish: Wish; setWish: (wish: Wish) => void } | null>(null);

/** Around a piece that is made with the buyer's own name, so that its buttons take the name along. */
export function LetteringScope({ children }: { children: ReactNode }) {
  const [wish, setWish] = useState<Wish>({ text: "", design: null });
  return <Wished.Provider value={{ wish, setWish }}>{children}</Wished.Provider>;
}

/** A link to the order page, or to WhatsApp, with what was typed. The same as any other link where nothing is typed. */
export function LetteringLink({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const wish = useContext(Wished)?.wish;
  const text = wish?.text.trim();
  let to = href;
  if (wish && text) {
    if (href.startsWith("https://wa.me/")) to = href + encodeURIComponent(` On it: ${letteringWords(text, wish.design)}.`);
    else to = `${href}${href.includes("?") ? "&" : "?"}${new URLSearchParams({ lettering: text, ...(wish.design ? { design: String(wish.design) } : {}) })}`;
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
    scope?.setWish({ text, design: null });
  }
  function choose(next: number) {
    setNumber(next);
    scope?.setWish({ text: drawn.text, design: next });
  }
  function show() {
    if (!typed.trim() || drawing) return;
    start(async () => {
      const made = await drawLettering(typed).catch((): Lettering => ({ text: typed.trim(), designs: [], problem: "That didn't go through. Check your connection and try again." }));
      setDrawn(made);
      setTyped(made.text);
      const first = made.designs.find((d) => d.number === number) ?? made.designs[0];
      if (first) setNumber(first.number);
      scope?.setWish({ text: made.text, design: first?.number ?? null });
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
            <SilverShine id="lettering-silver" />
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
