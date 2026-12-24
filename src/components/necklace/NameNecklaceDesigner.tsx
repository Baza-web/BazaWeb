"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { DownloadSimple, Info, Printer, ShareNetwork } from "@phosphor-icons/react";
import {
  MAX_NECKLACE_NAME,
  NECKLACE_MAKING,
  NECKLACE_MM,
  cleanNecklaceName,
  designFor,
  formatMm,
  necklaceFileName,
  necklaceHeightMm,
  necklaceSvgFile,
  necklaceWidthMm,
  type NecklaceDesign,
  type NecklaceMaking,
} from "@/lib/nameNecklace";
import { formatDate } from "@/lib/utils";
import { clientPicture, clientPictureSize, designPicture, saveFile, workshopPdf } from "./necklacePictures";
import { WorkshopSheet } from "./WorkshopSheet";

const PATH = "/name-necklaces";

function pageAddress(name: string, design: number | null) {
  const query = new URLSearchParams();
  if (name) query.set("name", name);
  if (design) query.set("design", String(design));
  return query.size ? `${PATH}?${query}` : PATH;
}

const partsText = (parts: number) => (parts === 1 ? "One piece" : `${parts} separate parts`);

function Artwork({ design, className }: { design: NecklaceDesign; className?: string }) {
  return (
    <svg viewBox={`0 0 ${design.width} ${design.height}`} className={className} aria-hidden="true">
      <path d={design.path} fillRule="evenodd" fill="currentColor" />
    </svg>
  );
}

export function NameNecklaceDesigner({
  name,
  designs,
  initialDesign,
  businessName,
}: {
  /** The name the designs below were drawn for; empty while only the sample is shown. */
  name: string;
  designs: NecklaceDesign[];
  initialDesign: number;
  businessName: string;
}) {
  const router = useRouter();
  const [drawing, startDrawing] = useTransition();
  const [typed, setTyped] = useState(name);
  const [chosen, setChosen] = useState<number | null>(designs.some((d) => d.number === initialDesign) ? initialDesign : null);
  // The side that was typed is the one that is kept exactly; the other follows from the design.
  const [size, setSize] = useState<{ side: "width" | "height"; text: string }>({ side: "width", text: String(NECKLACE_MM.default) });
  const [making, setMaking] = useState<NecklaceMaking>("crafting");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [canShare, setCanShare] = useState(false);
  // The very picture the client will get, so what is shown is what is sent.
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const chosenRef = useRef<HTMLHeadingElement>(null);

  const wanted = cleanNecklaceName(typed);
  const upToDate = wanted === name;
  const usable = designs.filter((d) => d.path);
  const picked = name ? usable.find((d) => d.number === chosen) : undefined;
  const design = picked ? designFor(picked, making) : null;
  const widthMm = design ? necklaceWidthMm(design, size.side, Number(size.text)) : NECKLACE_MM.default;
  const heightMm = design ? necklaceHeightMm(design, widthMm) : 0;
  const pictureSize = clientPictureSize(usable.length);
  const ready = Boolean(name) && upToDate && !drawing && usable.length > 0;

  useEffect(() => {
    setMounted(true);
    try {
      setCanShare(Boolean(navigator.canShare?.({ files: [new File([], "a.png", { type: "image/png" })] })));
    } catch {
      setCanShare(false);
    }
  }, []);

  useEffect(() => {
    const drawable = designs.filter((d) => d.path);
    if (!name || drawable.length === 0) return setPicture(null);
    let wantedStill = true;
    clientPicture(drawable, name, businessName)
      .then((blob) => wantedStill && setPicture({ blob, url: URL.createObjectURL(blob) }))
      .catch(() => wantedStill && setError("The picture for the client could not be drawn. Please reload the page."));
    return () => {
      wantedStill = false;
    };
  }, [name, designs, businessName]);
  useEffect(() => () => void (picture && URL.revokeObjectURL(picture.url)), [picture]);

  // Redraw shortly after the typing stops.
  useEffect(() => {
    if (upToDate) return;
    const timer = setTimeout(() => startDrawing(() => router.replace(pageAddress(wanted, chosen), { scroll: false })), 350);
    return () => clearTimeout(timer);
  }, [upToDate, wanted, chosen, router]);

  // With a design chosen, printing this page prints only the workshop sheet (see "Label print jobs" in globals.css).
  const printable = Boolean(design) && ready;
  useEffect(() => {
    if (!printable) return;
    document.documentElement.classList.add("label-print-mode");
    return () => document.documentElement.classList.remove("label-print-mode");
  }, [printable]);

  function choose(number: number, bringIntoView: boolean) {
    setChosen(number);
    setError(null);
    window.history.replaceState(null, "", pageAddress(name, number));
    if (bringIntoView) {
      // After the panel has been drawn.
      requestAnimationFrame(() => {
        chosenRef.current?.focus({ preventScroll: true });
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        chosenRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
      });
    }
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await job();
    } catch (e) {
      // Closing the phone's share window is not a fault.
      if (!(e instanceof DOMException && e.name === "AbortError")) setError("That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Saves the file, or hands it to the phone's own share window (WhatsApp, e-mail and so on). */
  const deliver = (make: () => Blob | Promise<Blob>, fileName: string, how: "download" | "share") =>
    run(async () => {
      const blob = await make();
      if (how === "download") return saveFile(blob, fileName);
      const file = new File([blob], fileName, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
      saveFile(blob, fileName);
      setNotice("This phone cannot share that kind of file directly. It is downloaded, so attach it in WhatsApp as a document.");
    });
  const send = (how: "download" | "share") =>
    picture && deliver(() => picture.blob, necklaceFileName(name, "necklace-designs.png"), how);
  const canSend = ready && !busy && Boolean(picture);

  const sheet = design && { design, making, name, widthMm, note: note.trim(), businessName, printedOn: formatDate(new Date()) };
  const finalName = design ? `design-${design.number}-${making}-${formatMm(widthMm)}mm` : "";
  const files = design && sheet
    ? [
        { label: "Printable", kind: "PDF", hint: "A4 page with the exact size", make: () => workshopPdf(sheet), fileName: necklaceFileName(name, `${finalName}.pdf`) },
        {
          label: "Editable",
          kind: "SVG",
          hint: "Opens in CorelDRAW, Illustrator and laser software",
          make: () => new Blob([necklaceSvgFile(design, widthMm)], { type: "image/svg+xml" }),
          fileName: necklaceFileName(name, `${finalName}.svg`),
        },
        { label: "Picture", kind: "PNG", hint: "To show the client the final design", make: () => designPicture(design), fileName: necklaceFileName(name, `design-${design.number}.png`) },
      ]
    : [];

  return (
    <div className="space-y-5">
      <section className="card space-y-4" aria-labelledby="necklace-step-name">
        <h2 id="necklace-step-name" className="section-title">1. The name</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-80">
            <label htmlFor="necklace-name" className="label">Name on the necklace</label>
            <input
              id="necklace-name"
              className="input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              maxLength={MAX_NECKLACE_NAME}
              placeholder="For example Basith"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              aria-describedby="necklace-name-help"
            />
          </div>
        </div>
        <p id="necklace-name-help" className="text-sm text-stone-600">
          Capital and small letters are drawn as you type them.
        </p>
        {name && upToDate && usable.length === 0 && (
          <p role="alert" className="text-sm font-medium text-red-700">
            These designs have English letters only. Type the name in English letters, without symbols.
          </p>
        )}
      </section>

      {name && usable.length > 0 && (
        <section className="card space-y-4" aria-labelledby="necklace-step-send" aria-busy={!canSend}>
          <div>
            <h2 id="necklace-step-send" className="section-title">2. All {usable.length} designs in one picture</h2>
            <p className="mt-1 text-sm text-stone-600">This is what the client sees. They answer with a number.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary min-h-[44px]" onClick={() => send("download")} disabled={!canSend}>
              <DownloadSimple size={18} aria-hidden="true" />
              Download for client
            </button>
            {canShare && (
              <button type="button" className="btn-secondary min-h-[44px]" onClick={() => send("share")} disabled={!canSend}>
                <ShareNetwork size={18} aria-hidden="true" />
                Share
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => send("download")}
            disabled={!canSend}
            aria-label="Save this picture"
            style={{ aspectRatio: `${pictureSize.width} / ${pictureSize.height}` }}
            className={`block w-full max-w-xl overflow-hidden rounded-lg border border-stone-300 bg-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 enabled:hover:border-ink-900 ${
              ready ? "" : "opacity-60"
            }`}
          >
            {picture ? (
              // Drawn in this browser, so there is nothing for next/image to optimise.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture.url} alt={`All ${usable.length} numbered designs for ${name}`} {...pictureSize} className="h-auto w-full" />
            ) : (
              <span className="text-sm text-stone-600">Drawing the picture…</span>
            )}
          </button>
        </section>
      )}

      {name && usable.length > 0 && (
        <section className="card space-y-4" aria-labelledby="necklace-step-choice">
          <h2 id="necklace-step-choice" ref={chosenRef} tabIndex={-1} className="section-title outline-none">
            3. {design ? `Design ${design.number} for ${name}` : "Which number did the client choose?"}
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Design number">
            {usable.map((d) => (
              <button
                key={d.number}
                type="button"
                aria-pressed={d.number === design?.number}
                onClick={() => choose(d.number, false)}
                className={`h-11 w-11 rounded-lg border text-base font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${
                  d.number === design?.number ? "border-ink-900 bg-ink-900 text-white" : "border-stone-300 bg-white text-ink-900 hover:border-ink-900"
                }`}
              >
                {d.number}
              </button>
            ))}
          </div>

          {design && (
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <div className="flex min-h-72 flex-col items-center justify-center rounded-lg border border-stone-200 bg-white p-6 text-ink-900">
                <Artwork design={design} className="max-h-72 w-full" />
              </div>
              <div className="space-y-5">
                <fieldset>
                  <legend className="label">How it is made</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(Object.keys(NECKLACE_MAKING) as NecklaceMaking[]).map((key) => (
                      <label
                        key={key}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-700 ${
                          making === key ? "border-ink-900 bg-stone-50" : "border-stone-300 bg-white hover:border-ink-900"
                        }`}
                      >
                        <input type="radio" name="necklace-making" className="mt-1 accent-ink-900" checked={making === key} onChange={() => setMaking(key)} />
                        <span>
                          <span className="block text-sm font-semibold text-ink-900">{NECKLACE_MAKING[key].label}</span>
                          <span className="block text-sm text-stone-600">{NECKLACE_MAKING[key].hint}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <div className="flex flex-wrap gap-3">
                    {([["width", "Width in mm", widthMm], ["height", "Height in mm", heightMm]] as const).map(([side, label, mm]) => (
                      <div key={side}>
                        <label htmlFor={`necklace-${side}`} className="label">{label}</label>
                        <input
                          id={`necklace-${side}`}
                          type="number"
                          inputMode="decimal"
                          className="input w-32"
                          min={1}
                          max={NECKLACE_MM.max}
                          step="any"
                          value={size.side === side ? size.text : formatMm(mm)}
                          onChange={(e) => setSize({ side, text: e.target.value })}
                          onBlur={() => size.side === side && setSize({ side, text: formatMm(mm) })}
                          aria-describedby="necklace-size-help"
                        />
                      </div>
                    ))}
                  </div>
                  <p id="necklace-size-help" className="mt-1.5 text-sm text-stone-600">
                    Type either one and the other follows. It prints at exactly this size, up to {NECKLACE_MM.max} mm.
                  </p>
                </div>
                <div>
                  <label htmlFor="necklace-note" className="label">Note for the workshop (optional)</label>
                  <textarea
                    id="necklace-note"
                    className="input"
                    rows={2}
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="For example 18K yellow gold, 18 inch chain"
                  />
                </div>
                {making === "crafting" && design.parts > 1 && (
                  <p className="flex items-start gap-2 text-sm text-stone-700">
                    <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {design.parts} separate parts, for example the dot of an i. The workshop has to join them.
                  </p>
                )}
                <button type="button" className="btn-primary" onClick={() => window.print()} disabled={!ready}>
                  <Printer size={18} aria-hidden="true" />
                  Print at exact size
                </button>
                <div>
                  <h3 className="label">Files to download or send on WhatsApp</h3>
                  <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200">
                    {files.map((f) => (
                      <li key={f.kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3">
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-ink-900">{f.label} ({f.kind})</span>
                          <span className="block text-sm text-stone-600">{f.hint}</span>
                        </span>
                        <span className="flex gap-2">
                          <button type="button" className="btn-secondary" disabled={!ready || busy} aria-label={`Download ${f.kind}`} onClick={() => deliver(f.make, f.fileName, "download")}>
                            <DownloadSimple size={18} aria-hidden="true" />
                            Download
                          </button>
                          {canShare && (
                            <button type="button" className="btn-secondary" disabled={!ready || busy} aria-label={`Share ${f.kind}`} onClick={() => deliver(f.make, f.fileName, "share")}>
                              <ShareNetwork size={18} aria-hidden="true" />
                              Share
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <div aria-live="polite">
        {error && <p className="text-sm font-medium text-red-700">{error}</p>}
        {notice && <p className="text-sm font-medium text-stone-800">{notice}</p>}
      </div>

      <section aria-labelledby="necklace-designs" aria-busy={drawing || !upToDate}>
        <h2 id="necklace-designs" className="section-title mb-3">{name ? `The designs for ${name}` : "The 12 designs"}</h2>
        <ul className={`grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3 ${drawing ? "opacity-60" : ""}`}>
          {designs.map((d) => {
            const isChosen = d.number === design?.number;
            return (
              <li key={d.number}>
                <button
                  type="button"
                  disabled={!name || !d.path}
                  aria-pressed={isChosen}
                  aria-label={`Design ${d.number}, ${d.fontName}${d.path ? `, ${partsText(d.parts)}` : ", not available for this name"}`}
                  onClick={() => choose(d.number, true)}
                  className={`flex h-full w-full flex-col rounded-xl border bg-white p-3 text-left text-ink-900 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 enabled:hover:border-ink-900 ${
                    isChosen ? "border-ink-900 ring-1 ring-ink-900" : "border-stone-200"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink-900 text-lg font-semibold text-white">{d.number}</span>
                    <span className="text-sm text-stone-600">{d.fontName}</span>
                  </span>
                  <span className="flex h-44 w-full items-center justify-center px-3 py-4 sm:h-56">
                    {d.path ? <Artwork design={d} className="h-full w-full" /> : <span className="text-sm text-stone-600">Not available for this name</span>}
                  </span>
                  {name && d.path && <span className="text-xs text-stone-600">{partsText(d.parts)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {mounted &&
        printable &&
        sheet &&
        createPortal(
          <div data-print-job>
            <WorkshopSheet {...sheet} />
          </div>,
          document.body,
        )}
    </div>
  );
}
