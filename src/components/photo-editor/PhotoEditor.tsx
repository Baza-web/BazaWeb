"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as Press } from "react";
import { useHelp } from "@/components/listing-help/HelpContext";
import { countPhoto } from "@/app/(app)/listing-help/actions";
import { BACKGROUNDS, FIRST_LOOK, SIZES, backgroundImage, backgroundSrc, compose, pictureFile, pieceAlone, type Look } from "./compose";
import { CutProblem, load, maskBox, type Cut, type Cutter, type Progress } from "./cutter";

const SHOP = 1600;
const PREVIEW = 900;
const TABS = [["background", "Background"], ["light", "Adjust"], ["brush", "Edge"], ["sizes", "Sizes"]] as const;
type Tab = (typeof TABS)[number][0];

/**
 * A new background for one photo. Only the background changes: the piece is
 * the seller's own photo, point for point. The one exception is "Brighter or
 * darker", which is small and the same for every colour; there is no colour
 * slider on purpose, because buyers must see the real stone.
 */
export function PhotoEditor({ src, loose, cutter, onUse, onClose }: { src: string; loose: boolean; cutter: Cutter; onUse: (file: File, look: Look) => void; onClose: () => void }) {
  const help = useHelp();
  const dialog = useRef<HTMLDialogElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const [cut, setCut] = useState<Cut | null>(null);
  const [progress, setProgress] = useState<Progress>({ words: "Looking for the piece", part: null });
  const [problem, setProblem] = useState("");
  const [look, setLook] = useState<Look>(FIRST_LOOK);
  const [tab, setTab] = useState<Tab>("background");
  const [own, setOwn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brush, setBrush] = useState<{ back: boolean; size: number }>({ back: false, size: 6 });
  const [strokes, setStrokes] = useState<ImageData[]>([]);
  const [version, setVersion] = useState(0); // the edge was changed by hand
  const matrix = useRef<DOMMatrix | null>(null);
  const last = useRef<DOMPoint | null>(null);
  const piece = useRef<{ light: number; version: number; canvas: HTMLCanvasElement } | null>(null);

  const start = useCallback(async () => {
    setProblem("");
    setProgress({ words: "Looking for the piece", part: null });
    try {
      const picture = await load(src).catch(() => {
        throw new CutProblem("This photo couldn't be opened. Try again, or add the photo once more.");
      });
      const made = await cutter.cutOut(picture, loose, setProgress);
      if (help && !help.counted) {
        // It counts now, when there is something to show; not when the button was pressed.
        const answer = await countPhoto(help.on).catch(() => ({ error: "That didn't go through. Check your connection and try again." }));
        if ("error" in answer) throw new CutProblem(answer.error);
        help.update({ counted: true, open: true, left: answer.left });
      }
      setCut(made);
    } catch (err) {
      if ((err as Error).message === "closed") return;
      setProblem(err instanceof CutProblem ? err.message : "That didn't work. Your own photo is still there.");
    }
    // `help` changes when the stone is counted, which must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, loose, cutter]);

  const started = useRef(false);
  useEffect(() => {
    dialog.current?.showModal();
    if (!started.current) {
      started.current = true;
      void start();
    }
  }, [start]);

  // What is on the screen follows the choices.
  useEffect(() => {
    if (!cut || !view.current || own) return;
    let current = true;
    void backgroundImage(look.background).then(
      (background) => {
        if (!current || !view.current) return;
        if (!piece.current || piece.current.light !== look.light || piece.current.version !== version) piece.current = { light: look.light, version, canvas: pieceAlone(cut, look.light) };
        matrix.current = compose(view.current, cut, piece.current.canvas, background, look);
      },
      () => current && setProblem("The background didn't load. Check your connection and try again."),
    );
    return () => {
      current = false;
    };
  }, [cut, look, own, version]);

  const change = (next: Partial<Look>) => setLook((was) => ({ ...was, ...next }));

  /** Where on the photo's part a finger is. */
  function pointAt(event: Press<HTMLCanvasElement>): DOMPoint | null {
    if (!matrix.current || !view.current) return null;
    const seen = view.current.getBoundingClientRect();
    return new DOMPoint(((event.clientX - seen.left) / seen.width) * view.current.width, ((event.clientY - seen.top) / seen.height) * view.current.height).matrixTransform(matrix.current.inverse());
  }
  function paint(event: Press<HTMLCanvasElement>) {
    const to = pointAt(event);
    if (!to || !cut || !last.current || !matrix.current) return;
    const pen = cut.mask.getContext("2d")!;
    pen.globalCompositeOperation = brush.back ? "source-over" : "destination-out";
    pen.lineCap = "round";
    pen.lineWidth = ((brush.size / 100) * PREVIEW) / Math.hypot(matrix.current.a, matrix.current.b);
    pen.beginPath();
    pen.moveTo(last.current.x, last.current.y);
    pen.lineTo(to.x + 0.01, to.y);
    pen.stroke();
    pen.globalCompositeOperation = "source-over";
    last.current = to;
    setVersion((v) => v + 1);
  }
  const painting = tab === "brush" && !own && cut !== null;

  async function save(size: { key: string; w: number; h: number } | null) {
    if (!cut) return;
    setSaving(true);
    setProblem("");
    try {
      // The brush can have changed how far the piece reaches.
      const now = { ...cut, box: maskBox(cut.mask) ?? cut.box };
      if (!size) return onUse(await pictureFile(now, look, SHOP, SHOP), look);
      const url = URL.createObjectURL(await pictureFile(now, look, size.w, size.h));
      Object.assign(document.createElement("a"), { href: url, download: `gemlog-${size.key}.jpg` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setProblem("The picture couldn't be made. Close other apps and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="photo-editor-title"
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-white p-0 text-ink-900 backdrop:bg-ink-950/60 sm:m-auto sm:h-auto sm:max-h-[96dvh] sm:max-w-[880px] sm:rounded-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-2">
        <h2 id="photo-editor-title" className="text-lg font-semibold">
          New background
        </h2>
        <div className="flex gap-2">
          {cut && (
            <button type="button" onClick={() => setOwn(!own)} className="btn-secondary min-h-[44px] whitespace-nowrap !px-3">
              {own ? "After" : "Before"}
            </button>
          )}
          <button type="button" onClick={() => dialog.current?.close()} className="btn-secondary min-h-[44px] !px-3">
            Close
          </button>
        </div>
      </div>

      <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-6">
        {/* On a phone the picture stays in view while the controls under it move. */}
        <div className="min-w-0 max-sm:sticky max-sm:top-[61px] max-sm:z-[5] max-sm:-mx-4 max-sm:-mt-4 bg-white max-sm:py-3">
          <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-xl bg-stone-100 max-sm:w-[min(calc(100%-2rem),40dvh)]">
            {(!cut || own) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="Your own photo" className={`h-full w-full object-contain ${cut ? "" : "opacity-50"}`} />
            )}
            <canvas
              ref={view}
              width={PREVIEW}
              height={PREVIEW}
              role="img"
              aria-label={`The piece on ${BACKGROUNDS.find((b) => b.key === look.background)!.name.toLowerCase()}`}
              className={`absolute inset-0 h-full w-full ${cut && !own ? "" : "hidden"} ${painting ? "cursor-crosshair touch-none" : ""}`}
              onPointerDown={(e) => {
                if (!painting) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                const { width, height } = cut!.mask;
                setStrokes((was) => [...was.slice(-4), cut!.mask.getContext("2d")!.getImageData(0, 0, width, height)]);
                last.current = pointAt(e);
                paint(e);
              }}
              onPointerMove={(e) => painting && last.current && paint(e)}
              onPointerUp={() => (last.current = null)}
              onPointerCancel={() => (last.current = null)}
            />
            {!cut && !problem && (
              <div role="status" className="absolute inset-x-4 bottom-4 rounded-lg bg-white p-3 text-sm shadow-card">
                <p className="font-medium">{progress.words}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200">
                  <div className={`h-full rounded-full bg-brand-600 ${progress.part === null ? "w-1/3 motion-safe:animate-pulse" : ""}`} style={progress.part === null ? undefined : { width: `${Math.round(progress.part * 100)}%` }} />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          {problem && (
            <div role="alert" className="space-y-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <p>{problem}</p>
              {!cut && (
                <button type="button" onClick={() => void start()} className="btn-secondary min-h-[44px]">
                  Try again
                </button>
              )}
            </div>
          )}
          {!cut && !problem && <p className="text-sm leading-relaxed text-stone-600">This happens on your own phone or computer. The first time takes longest, because the tool (about 60 MB) has to load; Wi-Fi is best. After that it is kept.</p>}
          {cut && (
            <>
              <div role="tablist" aria-label="What to change" className="flex gap-1 rounded-xl bg-stone-100 p-1">
                {TABS.map(([key, name]) => (
                  <button key={key} type="button" role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls="photo-editor-panel" onClick={() => (setTab(key), setOwn(false))} className={`min-h-[44px] flex-auto rounded-lg px-2 text-sm font-medium ${tab === key ? "bg-white text-ink-900 shadow-sm" : "text-stone-600 hover:text-ink-900"}`}>
                    {name}
                  </button>
                ))}
              </div>
              <div id="photo-editor-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-4">
                {tab === "background" && (
                  <div role="group" aria-label="Background" className="grid grid-cols-4 items-start gap-3">
                    {BACKGROUNDS.map((b) => (
                      <button key={b.key} type="button" aria-pressed={look.background === b.key} onClick={() => (change({ background: b.key }), setOwn(false))} className="min-w-0 text-center text-xs text-stone-700">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={backgroundSrc(b.key)} alt="" className={`mb-1 aspect-square w-full rounded-lg border object-cover ${look.background === b.key ? "border-brand-600 ring-2 ring-brand-600" : "border-stone-300"}`} />
                        {b.name}
                      </button>
                    ))}
                  </div>
                )}
                {tab === "light" && (
                  <>
                    <Slider name="How large" value={Math.round(look.zoom * 100)} min={50} max={135} unit="%" onChange={(v) => change({ zoom: v / 100 })} />
                    <Slider name="Straighten" value={look.turn} min={-45} max={45} unit="°" onChange={(turn) => change({ turn })} />
                    <Slider name="Brighter or darker" value={look.light} min={-15} max={15} unit="" onChange={(light) => change({ light })} />
                    <Slider name="Shadow" value={look.shadow} min={0} max={100} unit="" onChange={(shadow) => change({ shadow })} />
                    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">There is no colour button, on purpose. Buyers see the stone as you photographed it, so fewer come back.</p>
                  </>
                )}
                {tab === "brush" && (
                  <>
                    <p className="text-sm text-stone-600">Draw on the picture with your finger or mouse.</p>
                    <div role="group" aria-label="The brush" className="grid grid-cols-2 gap-2">
                      {[false, true].map((back) => (
                        <button key={String(back)} type="button" aria-pressed={brush.back === back} onClick={() => setBrush({ ...brush, back })} className={`btn-secondary min-h-[44px] ${brush.back === back ? "!border-brand-600 ring-1 ring-brand-600" : ""}`}>
                          {back ? "Bring back" : "Rub out"}
                        </button>
                      ))}
                    </div>
                    <Slider name="Brush" value={brush.size} min={2} max={20} unit="" onChange={(size) => setBrush({ ...brush, size })} />
                    <button
                      type="button"
                      disabled={strokes.length === 0}
                      onClick={() => {
                        cut.mask.getContext("2d")!.putImageData(strokes.at(-1)!, 0, 0);
                        setStrokes((was) => was.slice(0, -1));
                        setVersion((v) => v + 1);
                      }}
                      className="btn-secondary min-h-[44px] w-full"
                    >
                      Undo
                    </button>
                  </>
                )}
                {tab === "sizes" && (
                  <>
                    <p className="text-sm text-stone-600">Your shop uses the square one. These are for posting, with the same background.</p>
                    <ul className="space-y-2">
                      {SIZES.map((s) => (
                        <li key={s.key}>
                          <button type="button" disabled={saving} onClick={() => void save(s)} className="btn-secondary min-h-[48px] w-full !justify-between">
                            {s.name}
                            <span className="text-brand-700">Save</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <div className="sticky bottom-0 space-y-2 border-t border-stone-100 bg-white pb-1 pt-3">
                <button type="button" disabled={saving} onClick={() => void save(null)} className="btn-primary min-h-[48px] w-full text-base disabled:cursor-wait">
                  {saving ? "Making it…" : "Use this photo"}
                </button>
                <p className="text-center text-sm text-stone-600">Your own photo stays in the listing too.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Slider({ name, value, min, max, unit, onChange }: { name: string; value: number; min: number; max: number; unit: string; onChange: (value: number) => void }) {
  return (
    <label className="block text-sm font-medium text-ink-900">
      <span className="flex justify-between">
        {name}
        <span className="font-normal text-stone-600">
          {value > 0 && min < 0 ? "+" : ""}
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-full cursor-pointer accent-brand-600" />
    </label>
  );
}
