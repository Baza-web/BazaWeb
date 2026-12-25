"use client";

import { useState } from "react";
import { CaretLeft, CaretRight } from "@/components/icons";
import { photoAt } from "@/lib/shopifyStones";
import { LINER } from "./look";

export function PhotoGallery({ images, name }: { images: string[]; name: string }) {
  const [at, setAt] = useState(0);
  const go = (by: number) => setAt((n) => (n + by + images.length) % images.length);
  const arrow = "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center border border-paper-ink bg-white text-paper-ink hover:bg-paper-pale";
  return (
    <div className="flex flex-col gap-3 md:flex-row-reverse">
      <div className={`relative aspect-square min-w-0 flex-1 border border-paper-ink p-4 sm:p-7 ${LINER}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoAt(images[at], 1400)} alt={images.length > 1 ? `${name}, photo ${at + 1} of ${images.length}` : name} className="h-full w-full border-4 border-white bg-white object-contain shadow-[0_12px_22px_rgba(20,33,61,.34)] sm:border-8" />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${arrow} left-3`}><CaretLeft size={20} aria-hidden="true" /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${arrow} right-3`}><CaretRight size={20} aria-hidden="true" /></button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto p-1 md:max-h-[34rem] md:flex-col md:overflow-y-auto" aria-label="Photos">
          {images.map((src, i) => (
            <li key={src} className="shrink-0">
              <button type="button" onClick={() => setAt(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === at} className={`block h-16 w-16 overflow-hidden border-2 ${i === at ? "border-paper-ink" : "border-transparent opacity-75 hover:opacity-100"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoAt(src, 160)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
