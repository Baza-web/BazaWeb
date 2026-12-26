"use client";

import { useState } from "react";

/** A piece's photos: one large, whole, on plain grey, and the others small under it to choose from. */
export function ItemPhotos({ name, photos }: { name: string; photos: { large: string; small: string }[] }) {
  const [at, setAt] = useState(0);
  const shown = photos[at] ?? photos[0];
  return (
    <div className="min-w-0 md:order-1">
      <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-stone-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shown.large} alt={name} className="h-60 w-full object-contain md:h-[360px]" />
      </div>
      {photos.length > 1 && (
        <div role="group" aria-label="Photos" className="mt-2 flex gap-2 overflow-x-auto p-1">
          {photos.map((p, i) => (
            <button
              key={p.small}
              type="button"
              onClick={() => setAt(i)}
              aria-pressed={p === shown}
              aria-label={`Photo ${i + 1} of ${photos.length}`}
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border bg-stone-100 ${p === shown ? "border-brand-600 ring-1 ring-brand-600" : "border-stone-200 hover:border-stone-400"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.small} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
