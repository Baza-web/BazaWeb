"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CheckCircle, DownloadSimple, Plus, Printer, ShareNetwork, Trash } from "@phosphor-icons/react";
import { addNecklaces, drawChosen, drawForClient, markNecklacesPrinted, putNecklaceBack, removeNecklace } from "@/app/(app)/name-necklaces/actions";
import {
  MAX_NECKLACE_NAME,
  NECKLACE_MAKING,
  NECKLACE_MM,
  designFor,
  formatMm,
  necklaceFileName,
  necklaceHeightMm,
  necklaceWidthMm,
  type NecklaceDesign,
  type NecklaceMaking,
} from "@/lib/nameNecklace";
import { MAX_NECKLACE_LIST, MAX_NECKLACE_LIST_NOTE, namesFromText, necklaceListPages, necklaceListSvg, type NecklaceLists, type NecklaceOrder, type NecklaceRow } from "@/lib/necklaceSheet";
import { formatDate } from "@/lib/utils";
import { ListSheet } from "./ListSheet";
import { NOT_SHARED, clientPicture, deliverFile, listPdf, sharesFiles } from "./necklacePictures";
import { useNecklaceList } from "./useNecklaceList";

const drawingKey = (name: string, design: number) => `${design} ${name}`;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const FULL = `The list holds ${MAX_NECKLACE_LIST} names. Print or remove some first.`;

export function NecklaceList({
  businessId,
  businessName,
  designNames,
  initial,
  orders,
}: {
  businessId: string;
  businessName: string;
  initial: NecklaceLists;
  /** The open orders this person may put a necklace to. */
  orders: NecklaceOrder[];
  designNames: { number: number; fontName: string }[];
}) {
  const [drawings, setDrawings] = useState<Record<string, NecklaceDesign>>({});
  const [typed, setTyped] = useState("");
  const [allWidth, setAllWidth] = useState(String(NECKLACE_MM.default));
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "bad" | "good"; text: string } | null>(null);
  const [canShare, setCanShare] = useState(false);
  /** Left out of this print, on this screen only: a colleague may be printing them. */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  /** What this screen last printed or saved as a file, so one added since is never marked as printed. */
  const [lastSheet, setLastSheet] = useState<ReadonlySet<string> | null>(null);
  const pictures = useRef(new Map<string, Blob>());

  const { lists, state, ask, change, type, isTyping } = useNecklaceList(initial, businessId, (names, stillHere) =>
    setMessage({
      tone: stillHere > 0 ? "bad" : "good",
      text: `${names > 0 ? `${count(names, "name")} kept on this device ${names === 1 ? "is" : "are"} now on the shared list. ` : ""}${
        stillHere > 0 ? `${count(stillHere, "name")} did not fit and ${stillHere === 1 ? "is" : "are"} still kept on this device. Print or remove some, then open this page again.` : ""
      }`.trim(),
    }),
  );
  const { rows, printed } = lists;

  /** The order of a necklace; a choice made just now is only in `orders` yet. */
  const orderOf = (row: NecklaceRow) => (row.orderId ? (lists.orders.find((o) => o.id === row.orderId) ?? orders.find((o) => o.id === row.orderId)) : undefined);

  useEffect(() => setCanShare(sharesFiles()), []);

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

  const drawingOf = (row: NecklaceRow) => (row.design ? drawings[drawingKey(row.name, row.design)] : undefined);
  const entries = rows.flatMap((row, i) => {
    const design = drawingOf(row);
    if (skipped.has(row.id) || !design?.path) return [];
    return [{ id: row.id, position: i + 1, name: row.name, design, making: row.making, widthMm: Number(row.widthMm), note: row.note.trim(), orderNumber: orderOf(row)?.number }];
  });
  const pages = necklaceListPages(entries);
  const waiting = rows.filter((r) => !r.design).length;
  // Printing while a chosen drawing is still on its way would silently leave that customer out.
  const drawing = missing !== "[]";
  const ready = entries.length > 0 && !drawing;
  const sheet = { pages, businessName, printedOn: formatDate(new Date()) };
  const sheetIds = useRef<string[]>([]);
  sheetIds.current = entries.map((e) => e.id);
  const done = entries.filter((e) => !lastSheet || lastSheet.has(e.id)).map((e) => e.id);

  // Printing this page prints only the sheet (see "Label print jobs" in globals.css).
  useEffect(() => {
    if (!ready) return;
    const remember = () => setLastSheet(new Set(sheetIds.current));
    document.documentElement.classList.add("label-print-mode");
    window.addEventListener("beforeprint", remember);
    return () => {
      document.documentElement.classList.remove("label-print-mode");
      window.removeEventListener("beforeprint", remember);
    };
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
      const { added, left, full } = await ask(() => addNecklaces(names));
      if (full) return setMessage({ tone: "bad", text: FULL });
      // What could not be added stays in the box, to be corrected.
      setTyped(left.join("\n"));
      if (left.length > 0) {
        setMessage({ tone: "bad", text: `Not added: ${left.join(", ")}. Use English letters without symbols, ${MAX_NECKLACE_NAME} letters at most.` });
      } else setMessage({ tone: "good", text: `${count(added, "name")} added.` });
    });

  const sendPicture = (row: NecklaceRow, how: "download" | "share") =>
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
      const onSheet = new Set(sheetIds.current);
      const blob = kind === "pdf" ? await listPdf(sheet) : new Blob([necklaceListSvg(pages)], { type: "image/svg+xml" });
      if (!(await deliverFile(blob, `name-necklaces-${entries.length}.${kind}`, how))) setMessage({ tone: "good", text: NOT_SHARED });
      setLastSheet(onSheet);
    });

  const finishPrinted = () =>
    run("printed", async () => {
      await ask(() => markNecklacesPrinted(done));
      setLastSheet(null);
      setMessage({ tone: "good", text: `${count(done.length, "necklace")} moved to Printed, at the bottom of this page.` });
    });
  const putBack = (row: NecklaceRow) =>
    run(row.id, async () => {
      const { full } = await ask(() => putNecklaceBack(row.id));
      setMessage(full ? { tone: "bad", text: FULL } : { tone: "good", text: `${row.name} is back on the list.` });
    });
  const remove = (row: NecklaceRow) => {
    if (window.confirm(`Remove ${row.name} from the list, for everyone?`)) void run(row.id, async () => void (await ask(() => removeNecklace(row.id))));
  };
  const skip = (id: string, out: boolean) =>
    setSkipped((s) => {
      const next = new Set(s);
      if (out) next.add(id);
      else next.delete(id);
      return next;
    });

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
            Capital and small letters are drawn as you type them. Everyone in your shop who sells or makes necklaces sees this same list.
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
              <p className={`mt-1 text-sm ${state === "failed" ? "font-medium text-red-700" : "text-stone-600"}`} role="status">
                {state === "failed" ? "No connection. Trying again…" : state === "saving" ? "Saving…" : "Saved for everyone in your shop."}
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
                onClick={() => change(Object.fromEntries(rows.map((r) => [r.id, { widthMm: allWidth }])))}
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
              const order = orderOf(row);
              return (
                <li key={row.id} id={`necklace-${row.id}`} aria-label={`${i + 1}. ${row.name}`} className="grid scroll-mt-20 target:bg-brand-50 gap-3 p-3 lg:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,13rem)] lg:items-start">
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
                        onChange={(e) => change({ [row.id]: { design: e.target.value ? Number(e.target.value) : null } })}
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
                        onChange={(e) => type(row.id, { widthMm: e.target.value })}
                        onBlur={() => isTyping(row.id) && change({ [row.id]: { widthMm: formatMm(width ?? necklaceWidthMm({ width: 1, height: 1 }, "width", Number(row.widthMm))) } })}
                      />
                    </div>
                    <div>
                      <label htmlFor={`making-${row.id}`} className="label">Made by</label>
                      <select id={`making-${row.id}`} className="input min-h-[44px]" value={row.making} onChange={(e) => change({ [row.id]: { making: e.target.value as NecklaceMaking } })}>
                        {(Object.keys(NECKLACE_MAKING) as NecklaceMaking[]).map((key) => (
                          <option key={key} value={key}>{NECKLACE_MAKING[key].label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label htmlFor={`note-${row.id}`} className="label">Customer or note (optional)</label>
                      <input
                        id={`note-${row.id}`} className="input min-h-[44px]" maxLength={MAX_NECKLACE_LIST_NOTE} value={row.note}
                        onChange={(e) => change({ [row.id]: { note: e.target.value } }, 600)} placeholder="For example 18K yellow gold, Mrs Perera"
                      />
                    </div>
                    {(orders.length > 0 || order) && (
                      <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-3">
                        <div className="min-w-0 flex-1 basis-48">
                          <label htmlFor={`order-${row.id}`} className="label">Order (optional)</label>
                          <select id={`order-${row.id}`} className="input min-h-[44px]" value={row.orderId ?? ""} onChange={(e) => change({ [row.id]: { orderId: e.target.value || null } })}>
                            <option value="">No order</option>
                            {order && !orders.some((o) => o.id === order.id) && <option value={order.id}>{order.label}</option>}
                            {orders.map((o) => (
                              <option key={o.id} value={o.id}>{o.label}</option>
                            ))}
                          </select>
                        </div>
                        {/* Never prefetched: the order would show the necklace as it was before the choice made here. */}
                        {order?.open && <Link prefetch={false} href={`/orders/${order.id}`} className="btn-secondary min-h-[44px]">Open the order</Link>}
                      </div>
                    )}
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
                        <input type="checkbox" className="h-5 w-5 accent-ink-900" checked={!skipped.has(row.id)} onChange={(e) => skip(row.id, !e.target.checked)} />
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
          {ready && done.length > 0 && (
            <div>
              <button type="button" className="btn-secondary min-h-[44px]" disabled={busy !== null} onClick={finishPrinted}>
                <CheckCircle size={18} aria-hidden="true" />
                Printed, take {done.length === 1 ? "it" : `these ${done.length}`} off the list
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
                  {orderOf(row) && (
                    <>
                      , {orderOf(row)!.open ? <Link prefetch={false} href={`/orders/${row.orderId}`} className="font-medium text-brand-700 underline">{orderOf(row)!.number}</Link> : orderOf(row)!.number}
                    </>
                  )}
                </span>
                <button type="button" className="btn-secondary min-h-[44px]" disabled={busy !== null} onClick={() => putBack(row)} aria-label={`Put ${row.name} back on the list`}>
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
