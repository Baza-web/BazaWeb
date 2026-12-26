"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useHelp } from "@/components/listing-help/HelpContext";
import type { Look } from "@/components/photo-editor/compose";
import type { Cutter } from "@/components/photo-editor/cutter";

const PhotoEditor = dynamic(() => import("@/components/photo-editor/PhotoEditor").then((m) => m.PhotoEditor), { ssr: false });

/** `of`: the editor made it, from the photo with this key. */
type Photo = { key: string; src: string; file?: File; of?: string };

const LONGEST_SIDE = 1600;

/**
 * A phone photo made ready for the web: smaller, always JPEG, and without the
 * place it was taken, which phones write inside the file. Someone who keeps
 * gems at home must not give that away with a photo.
 */
export async function ready(file: File, longestSide = LONGEST_SIDE): Promise<File> {
  const src = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = src;
    await picture.decode();
    return await drawn(picture, longestSide);
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Drawn again as a JPEG, no longer than this on its longest side. */
export async function drawn(picture: HTMLImageElement, longestSide: number): Promise<File> {
  const scale = Math.min(1, longestSide / Math.max(picture.naturalWidth, picture.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("no picture");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

/**
 * Photos of a piece: add, take out, choose the first, and give one a new
 * background where the form has the listing helper (HelpProvider). Sends
 * `photos` (new files) and `photo` (the order), read by photosFrom.
 */
export function PhotoField({ had, max, describedBy, loose = true }: { had: string[]; max: number; describedBy?: string; loose?: boolean }) {
  const [photos, setPhotos] = useState<Photo[]>(() => had.map((src) => ({ key: src, src })));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const sent = useRef<HTMLInputElement>(null);
  const added = useRef<string[]>([]);
  const help = useHelp();
  const [editing, setEditing] = useState<Photo | null>(null);
  const [look, setLook] = useState<Look | null>(null); // the last one used, for the other photos
  const [doing, setDoing] = useState("");
  const cutter = useRef<Cutter | null>(null);
  useEffect(
    () => () => {
      added.current.forEach((src) => URL.revokeObjectURL(src));
      cutter.current?.stop();
    },
    [],
  );

  // What the form sends follows what is on the screen.
  useEffect(() => {
    const files = new DataTransfer();
    for (const p of photos) if (p.file) files.items.add(p.file);
    if (sent.current) sent.current.files = files.files;
  }, [photos]);

  async function add(list: FileList | null) {
    if (!list || list.length === 0) return;
    setBusy(true);
    setProblem("");
    const room = max - photos.length;
    const made: Photo[] = [];
    let unreadable = 0;
    for (const file of [...list].slice(0, room)) {
      try {
        const small = await ready(file);
        const src = URL.createObjectURL(small);
        added.current.push(src);
        made.push({ key: src, src, file: small });
      } catch {
        unreadable++;
      }
    }
    setPhotos((now) => [...now, ...made]);
    setProblem([unreadable > 0 ? `${unreadable === 1 ? "One photo" : `${unreadable} photos`} couldn't be opened. Try a JPG or PNG.` : "", list.length > room ? `A piece can have ${max} photos.` : ""].filter(Boolean).join(" "));
    setBusy(false);
  }

  async function edit(p: Photo) {
    const { Cutter } = await import("@/components/photo-editor/cutter");
    cutter.current ??= new Cutter();
    setProblem("");
    setEditing(p);
  }

  /** The new picture goes right before the seller's own, which stays. */
  function use(of: Photo, file: File) {
    const src = URL.createObjectURL(file);
    added.current.push(src);
    setPhotos((now) => {
      const rest = now.filter((x) => x.of !== of.key);
      const at = rest.findIndex((x) => x.key === of.key);
      return at < 0 ? rest : [...rest.slice(0, at), { key: src, src, file, of: of.key }, ...rest.slice(at)];
    });
  }

  const ownPhotos = photos.filter((p) => !p.of);
  const untouched = ownPhotos.filter((p) => !photos.some((x) => x.of === p.key));
  const hasRoom = photos.length < max;

  /** The same background and light for every photo that has none yet, as far as there is room. */
  async function doOthers() {
    if (!look || !cutter.current) return;
    const [{ load }, { pictureFile }] = await Promise.all([import("@/components/photo-editor/cutter"), import("@/components/photo-editor/compose")]);
    const todo = untouched.slice(0, max - photos.length);
    let failed = 0;
    for (const [i, p] of todo.entries()) {
      setDoing(`Photo ${i + 1} of ${todo.length}…`);
      try {
        use(p, await pictureFile(await cutter.current.cutOut(await load(p.src), loose, () => {}), { ...look, turn: 0 }, 1600, 1600));
      } catch {
        failed++;
      }
    }
    cutter.current.stop();
    setDoing("");
    setProblem(failed > 0 ? `${failed === 1 ? "One photo" : `${failed} photos`} couldn't be done. Your own is still there.` : "");
  }

  const fileNumber = (p: Photo) => photos.filter((x) => x.file).indexOf(p);

  return (
    <div>
      {photos.length > 0 && (
        <ul data-photo className="mb-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {photos.map((p, i) => (
            <li key={p.key} className="min-w-0">
              <div className={`relative aspect-square overflow-hidden rounded-lg bg-stone-100 ${i === 0 ? "ring-2 ring-brand-600" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute inset-x-0 bottom-0 bg-ink-950/80 py-1 text-center text-xs font-medium text-white">Buyers see this first</span>}
              </div>
              <div className="flex flex-wrap justify-between">
                <button type="button" onClick={() => setPhotos((now) => now.filter((x) => x !== p))} aria-label={`Take out photo ${i + 1}`} className="min-h-[44px] text-sm font-medium text-red-700 underline-offset-4 hover:underline">
                  Take out
                </button>
                {i > 0 && (
                  <button type="button" onClick={() => setPhotos((now) => [p, ...now.filter((x) => x !== p)])} aria-label={`Show photo ${i + 1} first`} className="min-h-[44px] text-sm font-medium text-brand-700 underline-offset-4 hover:underline">
                    First
                  </button>
                )}
              </div>
              {help?.open && !p.of && (hasRoom || photos.some((x) => x.of === p.key)) && (
                <button type="button" disabled={doing !== ""} onClick={() => void edit(p)} aria-label={`New background for photo ${i + 1}`} className="btn-secondary min-h-[44px] w-full !px-1">
                  New background
                </button>
              )}
              <input type="hidden" name="photo" value={p.file ? `new:${fileNumber(p)}` : `keep:${p.src}`} />
            </li>
          ))}
        </ul>
      )}
      {look && untouched.length > 0 && hasRoom && (
        <button type="button" disabled={doing !== ""} onClick={() => void doOthers()} className="btn-secondary mb-3 min-h-[48px] w-full text-base disabled:cursor-wait">
          {doing || `Same background for ${untouched.length === 1 ? "the other photo" : `the other ${Math.min(untouched.length, max - photos.length)} photos`}`}
        </button>
      )}
      {editing && cutter.current && (
        <PhotoEditor
          key={editing.key}
          src={editing.src}
          loose={loose}
          cutter={cutter.current}
          onClose={() => {
            cutter.current?.stop(); // it takes a lot of memory
            setEditing(null);
          }}
          onUse={(file, used) => {
            use(editing, file);
            setLook(used);
            cutter.current?.stop();
            setEditing(null);
          }}
        />
      )}
      <input ref={sent} type="file" name="photos" multiple className="hidden" tabIndex={-1} aria-hidden="true" />
      {photos.length < max && (
        <label className={`btn-secondary relative min-h-[52px] w-full border-dashed text-base ${busy ? "cursor-wait opacity-60" : ""} focus-within:ring-2 focus-within:ring-brand-500`}>
          {busy ? "Getting the photos ready…" : photos.length === 0 ? "Take or choose photos" : "Add more photos"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={busy}
            aria-describedby={describedBy}
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(e) => {
              const input = e.currentTarget;
              void add(input.files).finally(() => (input.value = "")); // so the same photo can be chosen again
            }}
          />
        </label>
      )}
      <p role="status" className={problem ? "mt-1 text-sm text-red-700" : "sr-only"}>
        {problem || doing || (busy ? "Getting the photos ready" : "")}
      </p>
    </div>
  );
}
