"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "@/components/icons";
import { SPIN_ROWS, pictureAt, spinName } from "@/lib/spin";

const A_SECOND = 7; // pictures, when it turns by itself

/** The piece, to turn with a finger, the mouse or the arrow keys. */
export function SpinView({ files, full, name, from, className = "" }: { files: string[]; full: boolean; name: string; /** Where it comes from, for people who didn't make it. */ from?: string; className?: string }) {
  const count = files.length * SPIN_ROWS;
  const [at, setAt] = useState(0);
  const [there, setThere] = useState<number[]>([]);
  const [broken, setBroken] = useState(false);
  const [turning, setTurning] = useState(false);
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const hold = useRef<{ x: number; at: number } | null>(null);
  const loaded = there.length === files.length;
  const shown = pictureAt(at, count, full);

  // It starts by itself once everything is here, unless the person asked their device for less movement.
  useEffect(() => {
    if (loaded && !matchMedia("(prefers-reduced-motion: reduce)").matches) setTurning(true);
  }, [loaded]);
  useEffect(() => {
    if (!turning) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const passed = Math.min(100, now - last) / 1000;
      last = now;
      setAt((v) => v + passed * A_SECOND);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [turning]);

  const stop = () => (setTurning(false), setTouched(true));

  return (
    <div
      ref={box}
      className={`relative aspect-square w-full touch-pan-y select-none overflow-hidden bg-stone-100 ${loaded ? "cursor-grab active:cursor-grabbing" : ""} ${className}`}
      onPointerDown={(e) => {
        if (!loaded || (e.target as HTMLElement).closest("button")) return;
        hold.current = { x: e.clientX, at };
        stop();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (hold.current) setAt(hold.current.at + ((e.clientX - hold.current.x) / box.current!.clientWidth) * count * 0.75);
      }}
      onPointerUp={() => (hold.current = null)}
      onPointerCancel={() => (hold.current = null)}
    >
      {files.map((src, i) => (
        // Nine pictures in one tall file: moving it shows the next.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          draggable={false}
          ref={(img) => {
            if (img?.complete && img.naturalWidth > 0) setThere((v) => (v.includes(i) ? v : [...v, i]));
          }}
          onLoad={() => setThere((v) => (v.includes(i) ? v : [...v, i]))}
          onError={() => setBroken(true)}
          className="pointer-events-none absolute inset-x-0 top-0 w-full max-w-none"
          style={{ height: `${SPIN_ROWS * 100}%`, visibility: Math.floor(shown / SPIN_ROWS) === i ? "visible" : "hidden", transform: `translateY(-${((shown % SPIN_ROWS) * 100) / SPIN_ROWS}%)` }}
        />
      ))}
      <input
        type="range"
        min={0}
        max={count - 1}
        value={shown}
        aria-label={`Turn ${name}`}
        aria-valuetext={full ? `${Math.round((shown * 360) / count)} degrees` : `Picture ${shown + 1} of ${count}`}
        onChange={(e) => (stop(), setAt(Number(e.target.value)))}
        className="peer sr-only"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 border-4 border-transparent peer-focus-visible:border-brand-500" />
      {broken ? (
        <p role="status" className="absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-lg bg-ink-950/80 px-4 py-3 text-center text-sm text-white">It couldn&apos;t be loaded. Try again later.</p>
      ) : !loaded ? (
        <p role="status" className="absolute inset-x-0 bottom-4 text-center"><span className="rounded-lg bg-ink-950/80 px-3 py-2 text-sm text-white">Loading…</span></p>
      ) : (
        <>
          <span className="pointer-events-none absolute left-3 top-3 rounded-lg bg-ink-950/80 px-2.5 py-1.5 text-sm font-medium text-white">
            {spinName(full)}
            {from && <span className="block text-[13px] font-normal">{from}</span>}
          </span>
          {!touched && <span className="pointer-events-none absolute inset-x-0 bottom-4 text-center"><span className="rounded-lg bg-ink-950/80 px-3 py-2 text-sm text-white">Drag to turn it</span></span>}
          <button type="button" onClick={() => setTurning(!turning)} aria-label={turning ? "Stop turning" : "Turn by itself"} className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-lg bg-ink-950/80 text-white hover:bg-ink-950">
            {turning ? <Pause size={20} weight="fill" aria-hidden="true" /> : <Play size={20} weight="fill" aria-hidden="true" />}
          </button>
        </>
      )}
    </div>
  );
}
