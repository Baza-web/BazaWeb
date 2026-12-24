"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle, DownloadSimple, Plus, Printer, ShareNetwork, Trash } from "@phosphor-icons/react";
import { drawChosen, drawForClient, drawableNames } from "@/app/(app)/name-necklaces/actions";
import {
  MAX_NECKLACE_NAME,
  NECKLACE_MAKING,
  NECKLACE_MM,
  cleanNecklaceName,
  designFor,
  formatMm,
  necklaceFileName,
  necklaceHeightMm,
  necklaceWidthMm,
  type NecklaceDesign,
  type NecklaceMaking,
} from "@/lib/nameNecklace";
import { MAX_NECKLACE_LIST, MAX_NECKLACE_LIST_NOTE, namesFromText, necklaceListPages, necklaceListSvg } from "@/lib/necklaceSheet";
import { formatDate } from "@/lib/utils";
import { ListSheet } from "./ListSheet";
import { NOT_SHARED, clientPicture, deliverFile, listPdf, sharesFiles } from "./necklacePictures";

type Row = { id: string; name: string; design: number | null; widthMm: string; making: NecklaceMaking; note: string; include: boolean };
type Saved = { rows: Row[]; printed: Row[] };

const KEEP_PRINTED = 60;
const drawingKey = (name: string, design: number) => `${design} ${name}`;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The list as this browser kept it. Anything that isn't a row we wrote is left out. */
function readSaved(key: string): Saved {
  const rows = (value: unknown): Row[] =>
    (Array.isArray(value) ? value : [])
      .filter((r) => r && typeof r.id === "string" && typeof r.name === "string" && cleanNecklaceName(r.name))
      .slice(0, MAX_NECKLACE_LIST)
      .map((r) => ({
        id: r.id,
        name: cleanNecklaceName(r.name),
        design: Number.isInteger(r.design) ? r.design : null,
        widthMm: String(r.widthMm ?? NECKLACE_MM.default),
        making: r.making === "engraving" ? "engraving" : "crafting",
        note: String(r.note ?? "").slice(0, MAX_NECKLACE_LIST_NOTE),
        include: r.include !== false,
      }));
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return { rows: rows(saved?.rows), printed: rows(saved?.printed) };
  } catch {
    return { rows: [], printed: [] };
  }
}

export function NecklaceList({
  businessId,
  businessName,
  designNames,
}: {
  businessId: string;
  businessName: string;
  designNames: { number: number; fontName: string }[];
}) {
  const storageKey = `necklace-list:${businessId}`;
  // Null until this browser's list has been read.
  const [saved, setSaved] = useState<Saved | null>(null);
  const [drawings, setDrawings] = useState<Record<string, NecklaceDesign>>({});
  const [typed, setTyped] = useState("");
  const [allWidth, setAllWidth] = useState(String(NECKLACE_MM.default));
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "bad" | "good"; text: string } | null>(null);
  const [canShare, setCanShare] = useState(false);
  const pictures = useRef(new Map<string, Blob>());

  useEffect(() => {
    setSaved(readSaved(storageKey));
    setCanShare(sharesFiles());
  }, [storageKey]);
  useEffect(() => {
    if (!saved) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      setMessage({ tone: "bad", text: "This browser does not let the list be kept. Print it before you close the page." });
    }
  }, [saved, storageKey]);

  const rows = useMemo(() => saved?.rows ?? [], [saved]);
  const printed = saved?.printed ?? [];
  const change = (id: string, part: Partial<Row>) =>
    setSaved((s) => s && { ...s, rows: s.rows.map((r) => (r.id === id ? { ...r, ...part } : r)) });

  // Fetch the drawings that are chosen but not here yet.
  const missing = useMemo(
    () => JSON.stringify(rows.filter((r) => r.design && !drawings[drawingKey(r.name, r.design)]).map((r) => ({ name: r.name, design: r.design! }))),
    [rows, drawings],
  );
  const draw = useCallback(async (wanted: { name: string; design: number }[]) => {
    const found = await drawChosen(wanted);
    const got = wanted.flatMap((w, i) => (found[i] ? [[drawingKey(w.name, w.design), found[i]] as const] : []));
    if (got.length > 0) setDrawings((d) => ({ ...d, ...Object.fromEntries(got) }));
    if (got.length < wanted.length) throw new Error("Not every design was drawn.");
  }, []);
  useEffect(() => {
    const wanted = JSON.parse(missing) as { name: string; design: number }[];
    if (wanted.length === 0) return;
    draw(wanted).catch(() => setMessage({ tone: "bad", text: "Some designs could not be drawn. Check the connection and reload the page. Your list is kept." }));
  }, [missing, draw]);

  const drawingOf = (row: Row) => (row.design ? drawings[drawingKey(row.name, row.design)] : undefined);
  const entries = rows.flatMap((row, i) => {
    const design = drawingOf(row);
    if (!row.include || !design?.path) return [];
    return [{ id: row.id, position: i + 1, name: row.name, design, making: row.making, widthMm: Number(row.widthMm), note: row.note.trim() }];
  });
  const pages = necklaceListPages(entries);
  const waiting = rows.filter((r) => !r.design).length;
  // Printing while a chosen drawing is still on its way would silently leave that customer out.
  const drawing = missing !== "[]";
  const ready = entries.length > 0 && !drawing;
  const sheet = { pages, businessName, printedOn: formatDate(new Date()) };

  // Printing this page prints only the sheet (see "Label print jobs" in globals.css).
  useEffect(() => {
    if (!ready) return;
    document.documentElement.classList.add("label-print-mode");
    return () => document.documentElement.classList.remove("label-print-mode");
  }, [ready]);

  async function run(what: string, job: () => Promise<void>) {
    setBusy(what);
    setMessage(null);
    try {
      await job();
    } catch (e) {
      const kind = e instanceof DOMException ? e.name : "";
      // A phone only opens its share window right after a tap; by now the file is made, so the next tap works.
      if (kind === "NotAllowedError") setMessage({ tone: "good", text: "It is ready now. Tap Share once more." });
      else if (kind !== "AbortError") setMessage({ tone: "bad", text: "That did not work. Check the connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  const add = () =>
    run("add", async () => {
      const names = namesFromText(typed);
      if (names.length === 0) return setMessage({ tone: "bad", text: "Type at least one name, each on its own line." });
      if (rows.length + names.length > MAX_NECKLACE_LIST) {
        return setMessage({ tone: "bad", text: `The list holds ${MAX_NECKLACE_LIST} names. Print or remove some first.` });
      }
      const drawable = await drawableNames(names);
      const fits = (name: string, i: number) => drawable[i] && Array.from(name).length <= MAX_NECKLACE_NAME;
      const good = names.filter(fits);
      const left = names.filter((name, i) => !fits(name, i));
      const added = good.map((name): Row => ({
        id: crypto.randomUUID(), name: cleanNecklaceName(name), design: null, widthMm: String(NECKLACE_MM.default), making: "crafting", note: "", include: true,
      }));
      setSaved((s) => s && { ...s, rows: [...s.rows, ...added] });
      // What could not be added stays in the box, to be corrected.
      setTyped(left.join("\n"));
      if (left.length > 0) {
        setMessage({ tone: "bad", text: `Not added: ${left.join(", ")}. Use English letters without symbols, ${MAX_NECKLACE_NAME} letters at most.` });
      } else setMessage({ tone: "good", text: `${count(good.length, "name")} added.` });
    });

  const sendPicture = (row: Row, how: "download" | "share") =>
    run(row.id, async () => {
      let blob = pictures.current.get(row.name);
      if (!blob) {
        const designs = await drawForClient(row.name);
        if (designs.length === 0) throw new Error("Nothing was drawn.");
        blob = await clientPicture(designs, row.name, businessName);
        pictures.current.set(row.name, blob);
      }
      if (!(await deliverFile(blob, necklaceFileName(row.name, "necklace-designs.png"), how))) setMessage({ tone: "good", text: NOT_SHARED });
    });

  const sheetFile = (kind: "pdf" | "svg", how: "download" | "share") =>
    run(kind, async () => {
      const blob = kind === "pdf" ? await listPdf(sheet) : new Blob([necklaceListSvg(pages)], { type: "image/svg+xml" });
      if (!(await deliverFile(blob, `name-necklaces-${entries.length}.${kind}`, how))) setMessage({ tone: "good", text: NOT_SHARED });
    });

  function finishPrinted() {
    const done = new Set(entries.map((e) => e.id));
    setSaved((s) => s && { rows: s.rows.filter((r) => !done.has(r.id)), printed: [...s.rows.filter((r) => done.has(r.id)), ...s.printed].slice(0, KEEP_PRINTED) });
    setMessage({ tone: "good", text: `${count(done.size, "necklace")} moved to Printed, at the bottom of this page.` });
  }
  function putBack(row: Row) {
    if (rows.length >= MAX_NECKLACE_LIST) return setMessage({ tone: "bad", text: `The list holds ${MAX_NECKLACE_LIST} names. Print or remove some first.` });
    setSaved((s) => s && { rows: [...s.rows, { ...row, include: true }], printed: s.printed.filter((r) => r.id !== row.id) });
    setMessage({ tone: "good", text: `${row.name} is back on the list.` });
  }
  function remove(row: Row) {
    if (!window.confirm(`Remove ${row.name} from the list?`)) return;
    setSaved((s) => s && { ...s, rows: s.rows.filter((r) => r.id !== row.id) });
  }

  if (!saved) return <p className="text-sm text-stone-600">Opening your list…</p>;

  return (
    <div className="space-y-5">
      <section className="card space-y-3" aria-labelledby="list-add">
        <h2 id="list-add" className="section-title">1. Add the names</h2>
        <div className="max-w-md">
          <label htmlFor="list-names" className="label">One name on each line</label>
          <textarea
            id="list-names"
            className="input"
            rows={5}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={"Basith\nAyesha\nNimal"}
            autoCapitalize="words"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="list-names-help"
          />
          <p id="list-names-help" className="mt-1.5 text-sm text-stone-600">
            Capital and small letters are drawn as you type them. The list is kept on this phone or computer only.
          </p>
        </div>
        <button type="button" className="btn-primary min-h-[44px]" onClick={add} disabled={busy !== null}>
          <Plus size={18} aria-hidden="true" />
          Add to the list
        </button>
      </section>

      <div aria-live="polite">
        {message && <p className={`text-sm font-medium ${message.tone === "bad" ? "text-red-700" : "text-stone-800"}`}>{message.text}</p>}
      </div>

      {rows.length > 0 && (
        <section className="card space-y-4" aria-labelledby="list-customers">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="list-customers" className="section-title">2. {count(rows.length, "customer")}</h2>
              <p className="mt-1 text-sm text-stone-600">
                {waiting === 0 ? "Every customer has a design." : `${waiting} still to choose a design.`}
              </p>
            </div>
            <div className="flex items-end gap-2">
              <div>
                <label htmlFor="list-width" className="label">Same width for all, mm</label>
                <input
                  id="list-width" type="number" inputMode="decimal" step="any" min={NECKLACE_MM.min} max={NECKLACE_MM.max}
                  className="input min-h-[44px] w-28" value={allWidth} onChange={(e) => setAllWidth(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn-secondary min-h-[44px]"
                disabled={!(Number(allWidth) >= NECKLACE_MM.min && Number(allWidth) <= NECKLACE_MM.max)}
                onClick={() => setSaved((s) => s && { ...s, rows: s.rows.map((r) => ({ ...r, widthMm: allWidth })) })}
              >
                Use for all
              </button>
            </div>
          </div>
          <ol className="divide-y divide-stone-200 rounded-lg border border-stone-200">
            {rows.map((row, i) => {
              const plain = drawingOf(row);
              const design = plain?.path ? designFor(plain, row.making) : null;
              const width = design ? necklaceWidthMm(design, "width", Number(row.widthMm)) : null;
              return (
                <li key={row.id} aria-label={`${i + 1}. ${row.name}`} className="grid gap-3 p-3 lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,13rem)] lg:items-start">
                  <div className="space-y-2">
                    <p className="flex items-baseline gap-2">
                      <span className="text-sm tabular-nums text-stone-600">{i + 1}.</span>
                      <span className="min-w-0 break-words text-base font-semibold text-ink-900">{row.name}</span>
                    </p>
                    <div className="flex gap-2">
                      {canShare && (
                        <button type="button" className="btn-secondary min-h-[44px]" disabled={busy !== null} onClick={() => sendPicture(row, "share")} aria-label={`Share the 12 designs for ${row.name}`}>
                          <ShareNetwork size={18} aria-hidden="true" />
                          {busy === row.id ? "Drawing…" : "Share"}
                        </button>
                      )}
                      <button type="button" className="btn-secondary min-h-[44px]" disabled={busy !== null} onClick={() => sendPicture(row, "download")} aria-label={`Download the 12 designs for ${row.name}`}>
                        <DownloadSimple size={18} aria-hidden="true" />
                        {canShare ? "Save" : busy === row.id ? "Drawing…" : "12 designs"}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.4fr)_6rem_minmax(0,1fr)]">
                    <div className="col-span-2 sm:col-span-1">
                      <label htmlFor={`design-${row.id}`} className="label">Design chosen</label>
                      <select
                        id={`design-${row.id}`}
                        className="input min-h-[44px]"
                        value={row.design ?? ""}
                        onChange={(e) => change(row.id, { design: e.target.value ? Number(e.target.value) : null })}
                      >
                        <option value="">Not chosen yet</option>
                        {designNames.map((d) => (
                          <option key={d.number} value={d.number}>{d.number}. {d.fontName}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`width-${row.id}`} className="label">Width, mm</label>
                      <input
                        id={`width-${row.id}`} type="number" inputMode="decimal" step="any" min={NECKLACE_MM.min} max={NECKLACE_MM.max}
                        className="input min-h-[44px]"
                        value={row.widthMm}
                        onChange={(e) => change(row.id, { widthMm: e.target.value })}
                        onBlur={() => change(row.id, { widthMm: formatMm(width ?? necklaceWidthMm({ width: 1, height: 1 }, "width", Number(row.widthMm))) })}
                      />
                    </div>
                    <div>
                      <label htmlFor={`making-${row.id}`} className="label">Made by</label>
                      <select id={`making-${row.id}`} className="input min-h-[44px]" value={row.making} onChange={(e) => change(row.id, { making: e.target.value as NecklaceMaking })}>
                        {(Object.keys(NECKLACE_MAKING) as NecklaceMaking[]).map((key) => (
                          <option key={key} value={key}>{NECKLACE_MAKING[key].label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label htmlFor={`note-${row.id}`} className="label">Customer or note (optional)</label>
                      <input
                        id={`note-${row.id}`} className="input min-h-[44px]" maxLength={MAX_NECKLACE_LIST_NOTE} value={row.note}
                        onChange={(e) => change(row.id, { note: e.target.value })} placeholder="For example 18K yellow gold, Mrs Perera"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex h-24 items-center justify-center rounded-lg border border-stone-200 bg-white p-3 text-center text-sm text-stone-600">
                      {!row.design ? (
                        "Waiting for the customer's choice"
                      ) : design ? (
                        <svg viewBox={`0 0 ${design.width} ${design.height}`} className="h-full w-full text-ink-900" role="img" aria-label={`Design ${row.design} for ${row.name}`}>
                          <path d={design.path} fillRule="evenodd" fill="currentColor" />
                        </svg>
                      ) : plain ? (
                        <span className="font-medium text-red-700">Design {row.design} cannot write this name. Choose another.</span>
                      ) : (
                        "Drawing…"
                      )}
                    </div>
                    {design && width && (
                      <p className="text-sm tabular-nums text-stone-600">{formatMm(width)} x {formatMm(necklaceHeightMm(design, width))} mm</p>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-ink-900">
                        <input type="checkbox" className="h-5 w-5 accent-ink-900" checked={row.include} onChange={(e) => change(row.id, { include: e.target.checked })} />
                        Print this one
                      </label>
                      <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-stone-600 transition hover:bg-red-50 hover:text-red-700" onClick={() => remove(row)} aria-label={`Remove ${row.name}`}>
                        <Trash size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {rows.length > 0 && (
        <section className="card space-y-4" aria-labelledby="list-print" aria-busy={drawing}>
          <div>
            <h2 id="list-print" className="section-title">3. Print together</h2>
            <p className="mt-1 text-sm text-stone-600" role="status">
              {entries.length === 0
                ? "Choose a design for at least one customer."
                : `${count(entries.length, "necklace")} on ${count(pages.length, "A4 page")}, each at its exact size.${pages.length > 1 ? " A smaller width fits more on a page." : ""}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary min-h-[44px]" disabled={!ready} onClick={() => window.print()}>
              <Printer size={18} aria-hidden="true" />
              Print at exact size
            </button>
            {(["pdf", "svg"] as const).map((kind) => (
              <button key={kind} type="button" className="btn-secondary min-h-[44px]" disabled={!ready || busy !== null} onClick={() => sheetFile(kind, "download")}>
                <DownloadSimple size={18} aria-hidden="true" />
                {kind === "pdf" ? "Printable (PDF)" : "Editable (SVG)"}
              </button>
            ))}
            {canShare && (
              <button type="button" className="btn-secondary min-h-[44px]" disabled={!ready || busy !== null} onClick={() => sheetFile("pdf", "share")}>
                <ShareNetwork size={18} aria-hidden="true" />
                Share PDF
              </button>
            )}
          </div>
          {ready && (
            <div className="flex flex-wrap gap-4">
              {pages.map((cells, i) => (
                <svg key={i} viewBox="0 0 210 297" className="w-full max-w-sm rounded border border-stone-300 bg-white" role="img" aria-label={`A4 page ${i + 1} with ${count(cells.length, "necklace")}`}>
                  {cells.map((c) => (
                    <g key={c.title}>
                      <text x={c.x} y={c.y + 2.8} fontSize="3.2" fontWeight="600" fill="#1c1917">{c.title}</text>
                      <text x={c.x} y={c.y + 6.6} fontSize="2.6" fill="#57534e">{c.lines[0]}</text>
                      <path d={c.path} transform={`translate(${c.x} ${c.art.y}) scale(${c.art.scale})`} fillRule="evenodd" fill="#1c1917" />
                    </g>
                  ))}
                </svg>
              ))}
            </div>
          )}
          {ready && (
            <div>
              <button type="button" className="btn-secondary min-h-[44px]" onClick={finishPrinted}>
                <CheckCircle size={18} aria-hidden="true" />
                Printed, take {entries.length === 1 ? "it" : `these ${entries.length}`} off the list
              </button>
            </div>
          )}
        </section>
      )}

      {printed.length > 0 && (
        <details className="card">
          <summary className="flex min-h-[44px] cursor-pointer items-center font-medium text-ink-900">Printed ({printed.length})</summary>
          <ul className="mt-2 divide-y divide-stone-200">
            {printed.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 break-words text-ink-900">
                  {row.name}, design {row.design}, {row.widthMm} mm{row.note && `, ${row.note}`}
                </span>
                <button type="button" className="btn-secondary min-h-[44px]" onClick={() => putBack(row)} aria-label={`Put ${row.name} back on the list`}>
                  Put back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {ready && createPortal(<div data-print-job><ListSheet {...sheet} /></div>, document.body)}
    </div>
  );
}
