"use client";

import { useEffect, useRef, useState } from "react";

const FRAMES = 21;
const SIZE = 640;

/**
 * A stone that turns as the pointer moves over the page, and rocks slowly on
 * its own. `small` stands in until `still` has come; `turning` is one long picture of 21 views,
 * fetched only when the page has settled, and never for someone who asked
 * their device for less motion or less data.
 */
export function TurningGem({ still, turning, small, alt, first = false, resting = false, className = "" }: { still: string; turning: string; small: string; alt: string; first?: boolean; /** Held still by the visitor. */ resting?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const hold = useRef(resting);
  useEffect(() => void (hold.current = resting), [resting]);

  useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const draw = canvas.current?.getContext("2d");
    const el = box.current;
    if (!draw || !el || saver || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let stopped = false;
    let onScreen = true;
    let place = 0.5;
    let wanted = 0.5;
    let moved = -1e9;
    let last = -1;
    const views = new Image();

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (!onScreen || hold.current) return;
      if (now - moved > 2200) wanted = 0.5 + 0.42 * Math.sin(now / 2600);
      place += (wanted - place) * 0.07;
      const p = Math.min(1, Math.max(0, place)) * (FRAMES - 1);
      if (Math.abs(p - last) < 0.004) return;
      last = p;
      const i = Math.min(FRAMES - 2, Math.floor(p));
      const view = (n: number) => draw.drawImage(views, 0, n * SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
      draw.globalCompositeOperation = "copy";
      draw.globalAlpha = 1;
      view(i);
      draw.globalCompositeOperation = "source-atop";
      draw.globalAlpha = p - i;
      view(i + 1);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (e.pointerType === "touch") {
        if (e.clientY < r.top || e.clientY > r.bottom) return;
        wanted = (e.clientX - r.left) / r.width;
      } else wanted = e.clientX / window.innerWidth;
      moved = performance.now();
    };
    const seen = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
    const start = window.setTimeout(() => {
      views.src = turning;
      views
        .decode()
        .then(() => {
          if (stopped) return;
          seen.observe(el);
          window.addEventListener("pointermove", move, { passive: true });
          frame = requestAnimationFrame(tick);
          setReady(true);
        })
        .catch(() => {}); // the still picture stays
    }, 500);
    return () => {
      stopped = true;
      window.clearTimeout(start);
      cancelAnimationFrame(frame);
      seen.disconnect();
      window.removeEventListener("pointermove", move);
    };
  }, [turning]);

  return (
    <div ref={box} className={`relative motion-safe:animate-gem-in drop-shadow-[0_28px_34px_rgba(0,0,0,.55)] ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={still} alt={alt} width={1000} height={1000} fetchPriority={first ? "high" : "auto"} style={{ backgroundImage: `url(${small})` }} className={`absolute inset-0 h-full w-full bg-contain bg-center bg-no-repeat transition-opacity duration-500 ${ready ? "opacity-0" : ""}`} />
      <canvas ref={canvas} width={SIZE} height={SIZE} aria-hidden="true" className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${ready ? "" : "opacity-0"}`} />
    </div>
  );
}
