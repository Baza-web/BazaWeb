"use client";

import { useState } from "react";
import { ArrowsClockwise, CaretLeft, CaretRight } from "@/components/icons";
import { SpinView } from "@/components/spin/SpinView";
import type { Spin } from "@/components/spin/SpinField";
import { photoAt } from "@/lib/shopifyStones";
import { spinName } from "@/lib/spin";
import { LINER } from "./look";

export function PhotoGallery({ images, name, spin }: { images: string[]; name: string; spin: Spin | null }) {
  const [at, setAt] = useState(0);
  const [turning, setTurning] = useState(false);
  const go = (by: number) => setAt((n) => (n + by + images.length) % images.length);
  const arrow = "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg bg-paper-field text-paper-ink shadow-lg hover:bg-paper-pale";
  return (
    <div className="flex flex-col gap-3 md:flex-row-reverse">
      <div className={`relative aspect-square min-w-0 flex-1 rounded-2xl p-4 sm:p-8 ${LINER}`}>
        {turning && spin ? (
          <SpinView files={spin.files} full={spin.full} name={name} from="From the seller's own video" className="rounded-2xl shadow-[0_24px_40px_rgba(0,0,0,.26)]" />
        ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoAt(images[at], 1400)} alt={images.length > 1 ? `${name}, photo ${at + 1} of ${images.length}` : name} className="h-full w-full rounded-2xl bg-paper-field object-contain shadow-[0_24px_40px_rgba(0,0,0,.26)]" />
        )}
        {spin && !turning && (
          <button type="button" onClick={() => setTurning(true)} className="absolute bottom-6 left-1/2 flex min-h-[44px] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg bg-paper-field px-4 text-[15px] font-semibold text-paper-ink shadow-lg hover:bg-paper-pale sm:bottom-10">
            <ArrowsClockwise size={20} aria-hidden="true" />
            {spinName(spin.full)}
          </button>
        )}
        {images.length > 1 && !turning && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${arrow} left-3`}><CaretLeft size={20} aria-hidden="true" /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${arrow} right-3`}><CaretRight size={20} aria-hidden="true" /></button>
          </>
        )}
      </div>
      {(images.length > 1 || spin) && (
        <ul className="flex gap-2 overflow-x-auto p-1 md:max-h-[34rem] md:flex-col md:overflow-y-auto" aria-label="Photos">
          {images.map((src, i) => (
            <li key={src} className="shrink-0">
              <button type="button" onClick={() => (setAt(i), setTurning(false))} aria-label={`Show photo ${i + 1}`} aria-current={!turning && i === at} className={`block h-16 w-16 overflow-hidden rounded-xl border-2 ${!turning && i === at ? "border-paper-ink" : "border-transparent opacity-75 hover:opacity-100"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoAt(src, 160)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
          {spin && (
            <li className="shrink-0">
              <button type="button" onClick={() => setTurning(true)} aria-label={`Show the ${spinName(spin.full)}`} aria-current={turning} className={`grid h-16 w-16 place-items-center rounded-xl border-2 bg-paper-pale text-[13px] font-bold ${turning ? "border-paper-ink" : "border-transparent hover:border-paper-line"}`}>
                {spin.full ? "360°" : <ArrowsClockwise size={24} aria-hidden="true" />}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
