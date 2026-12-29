"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Cutter } from "@/components/photo-editor/cutter";
import { photoAt } from "@/lib/shopifyStones";
import { saveReady } from "../actions";

const PhotoEditor = dynamic(() => import("@/components/photo-editor/PhotoEditor").then((m) => m.PhotoEditor), { ssr: false });

/** A piece from Shopify gets a first photo with a new background. Its own photos stay behind it, and Shopify itself is not changed. */
export function CoverForm({ id, photos, cover, loose }: { id: string; photos: string[]; cover: string | null; loose: boolean }) {
  const router = useRouter();
  const cutter = useRef<Cutter | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [made, setMade] = useState<{ file: File; src: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => () => cutter.current?.stop(), []);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.src)), [made]);

  async function open(n: number) {
    const { Cutter } = await import("@/components/photo-editor/cutter");
    cutter.current ??= new Cutter();
    setEditing(n);
  }
  const close = () => (cutter.current?.stop(), setEditing(null));
  async function save(what: File | "none") {
    setSaving(true);
    setProblem("");
    const form = new FormData();
    form.set("cover", what);
    const answer = await saveReady(id, form).catch(() => ({ error: "That didn't go through. Check your connection and try again." }));
    setSaving(false);
    if (answer.error) return setProblem(answer.error);
    setMade(null);
    router.refresh();
  }

  const shown = made?.src ?? cover;
  return (
    <section className="card space-y-3" aria-labelledby="listing-cover">
      <h2 id="listing-cover" className="section-title">
        First photo
      </h2>
      <p className="text-sm text-stone-600">{shown ? "Buyers see this one first, then the photos from Shopify." : "Give one of your photos a white background. Buyers see it first, then the photos from Shopify. Nothing changes in Shopify."}</p>
      {shown && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown} alt="The first photo" className="mx-auto aspect-square w-full max-w-sm rounded-xl border border-stone-200 object-cover" />
      )}
      {made ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={() => void save(made.file)} className="btn-primary min-h-[48px] flex-1 text-base disabled:cursor-wait">
            {saving ? "Saving…" : "Save this photo"}
          </button>
          <button type="button" disabled={saving} onClick={() => setMade(null)} className="btn-secondary min-h-[48px]">
            Don&apos;t use it
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm font-medium text-ink-900">{shown ? "Make another one from" : "Choose the photo to start from"}</p>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {photos.map((src, n) => (
              <li key={src}>
                <button type="button" onClick={() => void open(n)} aria-label={`Photo ${n + 1}`} className="block aspect-square w-full overflow-hidden rounded-lg border border-stone-300 hover:border-brand-600">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoAt(src, 240)} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
          {cover && (
            <button type="button" disabled={saving} onClick={() => void save("none")} className="min-h-[44px] text-sm font-medium text-red-700 underline-offset-4 hover:underline">
              Take it out
            </button>
          )}
        </>
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
      {editing !== null && cutter.current && (
        <PhotoEditor
          src={`/api/listing-help/${id}/shop-media?photo=${editing}`}
          loose={loose}
          cutter={cutter.current}
          onUse={(file) => {
            setMade({ file, src: URL.createObjectURL(file) });
            close();
          }}
          onClose={close}
        />
      )}
    </section>
  );
}
