"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Cutter } from "@/components/photo-editor/cutter";
import { SpinView } from "@/components/spin/SpinView";
import type { Made } from "@/components/spin/make";
import { squareAround } from "@/lib/shopVideo";
import { photoAt } from "@/lib/shopifyStones";
import { spinName } from "@/lib/spin";
import { countPhoto, saveReady } from "../actions";

const PhotoEditor = dynamic(() => import("@/components/photo-editor/PhotoEditor").then((m) => m.PhotoEditor), { ssr: false });

/** What one sitting is good for: everything waits in this page until it is looked at. */
const AT_ONCE = 25;

export type Piece = { id: string; name: string; loose: boolean; photos: string[]; price: string | null; hasCover: boolean; hasSpin: boolean };
type Ready = {
  from: number;
  cover: { file: File; src: string } | null;
  coverNote: string;
  spin: (Made & { shown: string[] }) | null;
  spinNote: string;
  useCover: boolean;
  useSpin: boolean;
  round: boolean | null;
  state: "look" | "again" | "saving" | "saved";
  problem: string;
};
const media = (id: string, what: string) => `/api/listing-help/${id}/shop-media?${what}`;
const said = (err: unknown, otherwise: string) => (err instanceof Error && err.message.endsWith(".") ? err.message : otherwise);

export function ReadyMany({ pieces: given, left: leftFirst, stones, mayOrder }: { pieces: Piece[]; left: string; stones: number; mayOrder: boolean }) {
  const [pieces] = useState(given); // a saved piece leaves the server's list, and must not leave this one
  const [ticked, setTicked] = useState(() => new Set(pieces.slice(0, AT_ONCE).map((p) => p.id)));
  const [ready, setReady] = useState<Record<string, Ready>>({});
  const [running, setRunning] = useState<{ ids: string[]; at: number; words: string } | null>(null);
  const [left, setLeft] = useState(leftFirst);
  const [editing, setEditing] = useState<Piece | null>(null);
  const cutter = useRef<Cutter | null>(null);
  const run = useRef(0);
  const addresses = useRef<string[]>([]);
  const address = (file: Blob) => {
    const a = URL.createObjectURL(file);
    addresses.current.push(a);
    return a;
  };
  useEffect(() => () => ((run.current = -1), cutter.current?.stop(), addresses.current.forEach((a) => URL.revokeObjectURL(a))), []);

  const waiting = Object.values(ready).filter((r) => r.state !== "saved" && (r.cover || r.spin)).length;
  const unsaved = running !== null || waiting > 0;
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [unsaved]);

  const change = (id: string, next: Partial<Ready>) => setReady((was) => (was[id] ? { ...was, [id]: { ...was[id], ...next } } : was));

  async function theCutter() {
    const { Cutter } = await import("@/components/photo-editor/cutter");
    return (cutter.current ??= new Cutter());
  }

  /** The photo on white. The stone counts when there is something to show, once, whatever is done with it later. */
  async function makeCover(piece: Piece, from: number, tell: (words: string) => void) {
    const [{ load }, { FIRST_LOOK, pictureFile }, cut] = await Promise.all([import("@/components/photo-editor/cutter"), import("@/components/photo-editor/compose"), theCutter()]);
    const photo = await load(media(piece.id, `photo=${from}`)).catch(() => {
      throw new Error("Shopify didn't send this photo. Try again in a few minutes.");
    });
    const made = await cut.cutOut(photo, piece.loose, (p) => tell(p.words));
    const answer = await countPhoto({ itemId: piece.id });
    if ("error" in answer) throw new Error(answer.error);
    setLeft(answer.left);
    const file = await pictureFile(made, FIRST_LOOK, 1600, 1600);
    return { file, src: address(file) };
  }

  async function makeView(piece: Piece, stopped: () => boolean, tell: (words: string) => void) {
    tell("Fetching its video");
    const res = await fetch(media(piece.id, "video"));
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("Shopify didn't send its video. Try again in a few minutes.");
    const video = URL.createObjectURL(await res.blob());
    try {
      const [{ goTo, makeSpin }, cut] = await Promise.all([import("@/components/spin/make"), theCutter()]);
      const around = async (v: HTMLVideoElement) => {
        const boxes = [];
        for (const part of [0.1, 0.4, 0.7]) {
          await goTo(v, v.duration * part);
          const box = await cut.where(v).catch(() => null);
          if (box) boxes.push(box);
        }
        return squareAround(boxes, v.videoWidth, v.videoHeight);
      };
      const made = await makeSpin(video, around, (part) => tell(`Making the turning view, ${Math.round(part * 100)}%`), stopped);
      return made && { ...made, shown: made.files.map(address) };
    } finally {
      URL.revokeObjectURL(video);
    }
  }

  async function start() {
    const mine = ++run.current;
    const chosen = pieces.filter((p) => ticked.has(p.id) && ready[p.id]?.state !== "saved").slice(0, AT_ONCE);
    const ids = chosen.map((p) => p.id);
    // Without this a phone or laptop goes to sleep half-way. Not every browser has it.
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    const stopped = () => run.current !== mine;
    for (const [at, piece] of chosen.entries()) {
      const tell = (words: string) => !stopped() && setRunning({ ids, at, words });
      tell("Fetching its photo");
      const result: Ready = { from: 0, cover: null, coverNote: "", spin: null, spinNote: "", useCover: true, useSpin: true, round: null, state: "look", problem: "" };
      if (!piece.hasCover) {
        try {
          result.cover = await makeCover(piece, 0, tell);
        } catch (err) {
          result.coverNote = said(err, "The photo didn't work out.");
        }
      }
      if (stopped()) break;
      if (!piece.hasSpin) {
        try {
          result.spin = await makeView(piece, stopped, tell);
          if (!result.spin) result.spinNote = "It has no video in Shopify.";
        } catch (err) {
          result.spinNote = said(err, "The video didn't work out.");
        }
      }
      if (stopped() && !result.cover && !result.spin) break;
      setReady((was) => ({ ...was, [piece.id]: result }));
      if (stopped()) break;
    }
    void awake?.release();
    if (!stopped()) {
      cutter.current?.stop(); // it takes a lot of memory
      setRunning(null);
    }
  }

  function stop() {
    run.current++;
    cutter.current?.stop();
    setRunning(null);
  }

  async function fromPhoto(piece: Piece, from: number) {
    change(piece.id, { state: "again", problem: "" });
    try {
      change(piece.id, { cover: await makeCover(piece, from, () => {}), from, coverNote: "", useCover: true, state: "look" });
    } catch (err) {
      change(piece.id, { state: "look", problem: said(err, "That photo didn't work out. Try another one.") });
    }
  }

  async function save(piece: Piece, r: Ready) {
    change(piece.id, { state: "saving", problem: "" });
    const form = new FormData();
    if (r.cover && r.useCover) form.set("cover", r.cover.file);
    if (r.spin && r.useSpin) {
      form.set("spin", "new");
      form.set("spinFull", r.spin.turn && r.round ? "yes" : "");
      r.spin.files.forEach((f) => form.append("spinFiles", f));
    }
    const answer = await saveReady(piece.id, form).catch(() => ({ error: "That didn't go through. Check your connection and try again." }));
    change(piece.id, answer.error ? { state: "look", problem: answer.error } : { state: "saved" });
  }

  const done = pieces.filter((p) => ready[p.id]);
  const rest = pieces.filter((p) => !ready[p.id]);
  const count = rest.filter((p) => ticked.has(p.id)).length;
  const saved = done.filter((p) => ready[p.id].state === "saved").length;

  return (
    <div className="space-y-5">
      {running ? (
        <section className="card sticky top-2 z-10 space-y-2" role="status">
          <p className="font-medium text-ink-900">
            Piece {running.at + 1} of {running.ids.length}: {pieces.find((p) => p.id === running.ids[running.at])?.name}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round((running.at / running.ids.length) * 100)}%` }} />
          </div>
          <p className="text-sm text-stone-600">{running.words}. Keep this page open and in front. You can look at the finished ones below meanwhile.</p>
          <button type="button" onClick={stop} className="btn-secondary min-h-[44px]">
            Stop
          </button>
        </section>
      ) : (
        rest.length > 0 && (
          <section className="card space-y-3">
            <button type="button" disabled={count === 0} onClick={() => void start()} className="btn-primary min-h-[48px] w-full text-base">
              {count === 0 ? "Tick the pieces first" : count === 1 ? "Make this one ready" : `Make these ${count} ready`}
            </button>
            <p className="text-sm text-stone-600">
              Best on a computer. It works by itself for a while, one piece after the other, and nothing is shown to buyers until you save it. Up to {AT_ONCE} at a time. {left}.
            </p>
            {stones < count && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{stones === 0 ? "There are no stones left for the photos. The turning views still work." : `The photos of only ${stones} can be made; the turning views of all.`}{mayOrder && " You can order more on the page of any piece."}</p>}
          </section>
        )
      )}

      {done.length > 0 && (
        <section aria-labelledby="look" className="space-y-3">
          <h2 id="look" className="section-title">
            Look at each one{saved > 0 && ` (${saved} saved)`}
          </h2>
          {done.map((p) => (
            <Card key={p.id} piece={p} r={ready[p.id]} busy={running !== null} change={(next) => change(p.id, next)} onSave={() => void save(p, ready[p.id])} onPhoto={(n) => void fromPhoto(p, n)} onEdit={() => void theCutter().then(() => setEditing(p))} />
          ))}
        </section>
      )}

      {rest.length > 0 && !running && (
        <section aria-labelledby="choose" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="choose" className="section-title">
              {done.length > 0 ? "The next ones" : "Pieces from Shopify"}
            </h2>
            <span className="flex gap-2">
              <button type="button" onClick={() => setTicked(new Set(rest.slice(0, AT_ONCE).map((p) => p.id)))} className="btn-secondary min-h-[44px]">
                Tick {Math.min(AT_ONCE, rest.length)}
              </button>
              <button type="button" onClick={() => setTicked(new Set())} className="btn-secondary min-h-[44px]">
                Tick none
              </button>
            </span>
          </div>
          <ul className="card divide-y divide-stone-100 !p-0">
            {rest.map((p) => (
              <li key={p.id} className="has-[:checked]:bg-brand-50">
                <label className="flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-stone-50">
                  <input
                    type="checkbox"
                    checked={ticked.has(p.id)}
                    disabled={!ticked.has(p.id) && count >= AT_ONCE}
                    onChange={(e) => {
                      const next = new Set(ticked);
                      if (e.target.checked) next.add(p.id);
                      else next.delete(p.id);
                      setTicked(next);
                    }}
                    className="h-5 w-5 shrink-0 rounded border-stone-300"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoAt(p.photos[0] ?? "", 100)} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-stone-100 object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink-900 [overflow-wrap:anywhere]">{p.name}</span>
                    <span className="block text-sm text-stone-600">{[p.price, p.hasCover ? "photo ready" : p.hasSpin ? "view ready" : null].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing && cutter.current && (
        <PhotoEditor
          src={media(editing.id, `photo=${ready[editing.id]?.from ?? 0}`)}
          loose={editing.loose}
          cutter={cutter.current}
          onUse={(file) => {
            change(editing.id, { cover: { file, src: address(file) }, coverNote: "", useCover: true });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function Card({ piece, r, busy, change, onSave, onPhoto, onEdit }: { piece: Piece; r: Ready; busy: boolean; change: (next: Partial<Ready>) => void; onSave: () => void; onPhoto: (n: number) => void; onEdit: () => void }) {
  if (r.state === "saved") {
    return (
      <p className="card flex flex-wrap items-center justify-between gap-2 !py-3 text-sm">
        <span className="min-w-0 font-medium text-ink-900 [overflow-wrap:anywhere]">{piece.name}</span>
        <span className="flex items-center gap-4 text-green-800">
          Saved
          <Link href={`/listing-help/${piece.id}`} target="_blank" className="inline-flex min-h-[44px] items-center font-medium text-brand-700 underline">
            Open it
          </Link>
        </span>
      </p>
    );
  }
  const nothing = !(r.cover && r.useCover) && !(r.spin && r.useSpin);
  const working = r.state !== "look";
  // The cutter does one thing at a time; while the others are being made these wait.
  const again = busy || working;
  return (
    <article className="card space-y-3" aria-label={piece.name}>
      <h3 className="font-medium text-ink-900 [overflow-wrap:anywhere]">{piece.name}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {!piece.hasCover && (
          <div className="min-w-0 space-y-2">
            {r.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.cover.src} alt="The new first photo" className={`aspect-square w-full rounded-xl border border-stone-200 object-cover ${r.useCover && !working ? "" : "opacity-40"}`} />
            ) : (
              <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">{r.coverNote}</p>
            )}
            {r.cover && (
              <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium text-ink-900">
                <input type="checkbox" checked={r.useCover} onChange={(e) => change({ useCover: e.target.checked })} className="h-5 w-5 rounded border-stone-300" />
                Use this photo first
              </label>
            )}
            <details>
              <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-brand-700">Not good? Try another photo</summary>
              <ul className="grid grid-cols-5 gap-2">
                {piece.photos.slice(0, 10).map((src, n) => (
                  <li key={src}>
                    <button type="button" disabled={again} aria-label={`Photo ${n + 1}`} aria-pressed={r.from === n} onClick={() => onPhoto(n)} className={`block aspect-square w-full overflow-hidden rounded-lg border disabled:opacity-50 ${r.from === n ? "border-brand-600 ring-1 ring-brand-600" : "border-stone-300"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoAt(src, 160)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" disabled={again} onClick={onEdit} className="btn-secondary mt-2 min-h-[44px] w-full">
                Put it right by hand
              </button>
              {busy && <p className="mt-1 text-sm text-stone-600">You can do this when the others are finished.</p>}
            </details>
          </div>
        )}
        {!piece.hasSpin && (
          <div className="min-w-0 space-y-2">
            {r.spin ? (
              <>
                <SpinView files={r.spin.shown} full={r.spin.turn && r.round === true} name={piece.name} className={`rounded-xl ${r.useSpin ? "" : "opacity-40"}`} />
                <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium text-ink-900">
                  <input type="checkbox" checked={r.useSpin} onChange={(e) => change({ useSpin: e.target.checked })} className="h-5 w-5 rounded border-stone-300" />
                  Use this view
                </label>
                {r.spin.turn && r.useSpin && (
                  <fieldset>
                    <legend className="text-sm text-ink-900">Does it go all the way round, once?</legend>
                    <div className="mt-1 flex gap-2">
                      {([[true, "Yes"], [false, "No"]] as const).map(([round, words]) => (
                        <label key={words} className={`btn-secondary min-h-[44px] flex-1 cursor-pointer focus-within:ring-2 focus-within:ring-brand-500 ${r.round === round ? "!border-brand-600 ring-1 ring-brand-600" : ""}`}>
                          <input type="radio" name={`round-${piece.id}`} checked={r.round === round} onChange={() => change({ round })} className="sr-only" />
                          {words}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {r.useSpin && <p className="text-sm text-stone-600">Buyers see “{spinName(r.spin.turn && r.round === true)}”.</p>}
              </>
            ) : (
              <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">{r.spinNote}</p>
            )}
          </div>
        )}
      </div>
      {r.problem && (
        <p role="alert" className="text-sm text-red-700">
          {r.problem}
        </p>
      )}
      {(r.cover || r.spin) && (
        <button type="button" disabled={nothing || working} onClick={onSave} className="btn-primary min-h-[48px] w-full text-base disabled:cursor-wait sm:w-auto sm:px-10">
          {r.state === "saving" ? "Saving…" : r.state === "again" ? "Making it…" : "Save"}
        </button>
      )}
    </article>
  );
}
