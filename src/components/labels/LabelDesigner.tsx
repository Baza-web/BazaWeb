"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle, Printer, Trash, WarningCircle, X } from "@/components/icons";
import { LabelView, SheetView } from "./LabelView";
import { deleteLabelTemplate, saveLabelTemplate } from "@/app/(app)/inventory/labels/actions";
import {
  A4,
  DEFAULT_SHEET,
  MIN_FONT_PT,
  MIN_MODULE_MM,
  MIN_QR_MM,
  STARTER_TEMPLATES,
  fittedFontPt,
  labelGeometry,
  snapQrToPrinterDots,
  PRINTER_DPI_OPTIONS,
  type PrinterDpi,
  labelLines,
  paginateSheet,
  round1,
  round2,
  scannability,
  sheetOverflow,
  type LabelItem,
  type LabelSpec,
  type LabelTemplateData,
  type SheetSpec,
} from "@/lib/labelLayout";

const PX_PER_MM = 96 / 25.4;
/** More than this in one job is almost certainly a typo in "copies", and a print dialog with thousands of pages can hang a small PC. */
const MAX_LABELS_PER_JOB = 1000;
const PREVIEW_LABELS = 6;
const STORAGE_KEY = "gemflow.labelPrint.v1";
const CUSTOM = "custom";

type Mode = "roll" | "sheet";
type Zoom = "fit" | number;

const SPEC_KEYS = [
  "widthMm",
  "heightMm",
  "layout",
  "qrSizeMm",
  "paddingMm",
  "fontSizePt",
  "showBusinessName",
  "showItemName",
  "showSku",
  "showGemstoneType",
  "showGemDetails",
  "showCaratWeight",
  "showMetal",
  "showPrice",
  "twoPanel",
  "panelWidthMm",
  "panelGapMm",
] as const satisfies readonly (keyof LabelSpec)[];

function specOf(source: LabelSpec): LabelSpec {
  const spec = {} as Record<string, unknown>;
  for (const key of SPEC_KEYS) spec[key] = source[key];
  return spec as LabelSpec;
}

function sameSpec(a: LabelSpec, b: LabelSpec) {
  return SPEC_KEYS.every((key) => a[key] === b[key]);
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.5,
  unit = "mm",
  help,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  help?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  // Follow the outside value when it changes for another reason (a template
  // was loaded) without fighting the user mid-typing ("12." is still 12).
  useEffect(() => {
    setText((current) => (Number(current) === value ? current : String(value)));
  }, [value]);

  const parsed = Number(text);
  const invalid = text.trim() === "" || !Number.isFinite(parsed) || parsed < min || parsed > max;

  return (
    <div>
      <label htmlFor={id} className="label">
        {label} {unit && <span className="font-normal text-stone-500">({unit})</span>}
      </label>
      <input
        id={id}
        className="input"
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={text}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid || help ? `${id}-help` : undefined}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(next) && next >= min && next <= max) onChange(next);
        }}
      />
      {(invalid || help) && (
        <p id={`${id}-help`} className={`mt-1 text-xs ${invalid ? "font-medium text-red-700" : "text-stone-500"}`}>
          {invalid ? `Enter a number from ${min} to ${max}.` : help}
        </p>
      )}
    </div>
  );
}

function Tick({
  label,
  checked,
  onChange,
  disabled,
  note,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  note?: string;
}) {
  return (
    <label className={`flex min-h-[44px] items-center gap-3 rounded-lg px-2 text-sm ${disabled ? "text-stone-400" : "cursor-pointer text-ink-900 hover:bg-stone-50"}`}>
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {label}
        {note && <span className="block text-xs text-stone-500">{note}</span>}
      </span>
    </label>
  );
}

/** Text plus an icon, never colour alone, so a warning still reads as one in greyscale or to a screen reader. */
function Notice({ tone, children }: { tone: "warning" | "info"; children: React.ReactNode }) {
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        tone === "warning" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-stone-200 bg-stone-50 text-stone-700"
      }`}
    >
      <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p>
        <span className="font-semibold">{tone === "warning" ? "Warning: " : "Note: "}</span>
        {children}
      </p>
    </div>
  );
}

function Scaled({ widthMm, heightMm, zoom, children }: { widthMm: number; heightMm: number; zoom: number; children: React.ReactNode }) {
  return (
    <div style={{ width: `${widthMm * PX_PER_MM * zoom}px`, height: `${heightMm * PX_PER_MM * zoom}px` }} className="shrink-0">
      <div style={{ width: `${widthMm}mm`, height: `${heightMm}mm`, transform: `scale(${zoom})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

export function LabelDesigner({
  items: initialItems,
  sample,
  templates,
  initialTemplateId,
  businessName,
  canManage,
  priceAvailable,
  missingCount,
}: {
  items: LabelItem[];
  /** Stand-in shown when no real item was selected, so a template can still be designed. Never printable. */
  sample: LabelItem;
  templates: LabelTemplateData[];
  initialTemplateId: string | null;
  businessName: string;
  canManage: boolean;
  /** False when the viewer's role may not see selling prices — the price line then can't be printed at all. */
  priceAvailable: boolean;
  missingCount: number;
}) {
  const router = useRouter();
  const firstTemplate = templates.find((t) => t.id === initialTemplateId) ?? templates[0] ?? null;

  const [templateId, setTemplateId] = useState<string>(firstTemplate?.id ?? CUSTOM);
  const [spec, setSpec] = useState<LabelSpec>(specOf(firstTemplate ?? STARTER_TEMPLATES[0]));
  const [name, setName] = useState(firstTemplate?.name ?? "");
  const [newName, setNewName] = useState("");
  const [items, setItems] = useState(initialItems);
  const [mode, setMode] = useState<Mode>("roll");
  const [printerDpi, setPrinterDpi] = useState<PrinterDpi | null>(null);
  const [sheet, setSheet] = useState<SheetSpec>(DEFAULT_SHEET);
  const [copies, setCopies] = useState(1);
  const [outline, setOutline] = useState(false);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [sheetPage, setSheetPage] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [paneWidth, setPaneWidth] = useState(0);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const paneRef = useRef<HTMLDivElement>(null);

  const selected = templates.find((t) => t.id === templateId) ?? null;
  const dirty = selected ? !sameSpec(specOf(selected), spec) || selected.name !== name.trim() : false;

  // Output preferences (not the label itself) are remembered per browser:
  // the same PC is plugged into the same printer tomorrow.
  useEffect(() => {
    setMounted(true);
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as { mode?: Mode; sheet?: SheetSpec; printerDpi?: number } | null;
      if (saved?.mode === "roll" || saved?.mode === "sheet") setMode(saved.mode);
      const savedDpi = PRINTER_DPI_OPTIONS.find((d) => d === saved?.printerDpi);
      if (savedDpi) setPrinterDpi(savedDpi);
      if (saved?.sheet && typeof saved.sheet.columns === "number") setSheet({ ...DEFAULT_SHEET, ...saved.sheet, startAt: 1 });
    } catch {
      // Unreadable/blocked storage just means defaults.
    }
  }, []);
  useEffect(() => {
    if (!mounted) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, sheet, printerDpi }));
    } catch {
      // Ignore — remembering is a convenience only.
    }
  }, [mounted, mode, sheet, printerDpi]);

  // While this page is open, printing prints ONLY the [data-print-job]
  // element below — see the "Label print jobs" rules in globals.css.
  useEffect(() => {
    document.documentElement.classList.add("label-print-mode");
    return () => document.documentElement.classList.remove("label-print-mode");
  }, []);

  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const observer = new ResizeObserver(([entry]) => setPaneWidth(entry.contentRect.width));
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  const update = <K extends keyof LabelSpec>(key: K, value: LabelSpec[K]) => {
    setMessage(null);
    setSpec((current) => ({ ...current, [key]: value }));
  };

  function chooseTemplate(id: string) {
    setMessage(null);
    setTemplateId(id);
    const template = templates.find((t) => t.id === id);
    if (template) {
      setSpec(specOf(template));
      setName(template.name);
    }
  }

  const hasItems = items.length > 0;
  const previewItems = hasItems ? items : [sample];
  const effectiveSpec = useMemo<LabelSpec>(() => ({ ...spec, showPrice: spec.showPrice && priceAvailable }), [spec, priceAvailable]);

  const requestedLabels = items.length * copies;
  const tooMany = requestedLabels > MAX_LABELS_PER_JOB;
  const jobLabels = useMemo(() => {
    const all: LabelItem[] = [];
    for (const item of items) for (let c = 0; c < copies && all.length < MAX_LABELS_PER_JOB; c++) all.push(item);
    return all;
  }, [items, copies]);

  const sheetPages = useMemo(() => paginateSheet(hasItems ? jobLabels : [sample], sheet), [hasItems, jobLabels, sample, sheet]);
  const shownSheetPage = Math.min(sheetPage, Math.max(sheetPages.length - 1, 0));

  // --- What the label will actually do, said in words ---
  const geo = labelGeometry(effectiveSpec);
  const worstModules = Math.max(...previewItems.map((i) => i.qr.modules));
  // Whole-dot squares only make sense for a label printer; an office printer
  // doing an A4 sheet is fine enough (600 dpi and up) not to need it.
  const dpi = mode === "roll" ? printerDpi : null;
  const printedQrMm = snapQrToPrinterDots(geo.qr, worstModules, dpi).w;
  const scan = scannability(printedQrMm, worstModules);
  const qrShrunk = geo.qr.w < effectiveSpec.qrSizeMm - 0.01;
  const qrSnapped = printedQrMm < geo.qr.w - 0.01;
  const maxLines = Math.max(...previewItems.map((i) => labelLines(effectiveSpec, i, businessName).length));
  const fontPt = fittedFontPt(effectiveSpec, geo.text.h, maxLines);
  const noTextRoom = maxLines > 0 && (geo.text.w < 3 || geo.text.h <= 0);
  const overflowText = mode === "sheet" ? sheetOverflow(effectiveSpec, sheet) : null;
  const perSheet = sheet.columns * sheet.rows;

  // --- Zoom ---
  const pageWidthMm = mode === "sheet" ? A4.widthMm : effectiveSpec.widthMm;
  const available = Math.max(paneWidth - 32, 120);
  const fitZoom = mode === "sheet" ? Math.min(available / (pageWidthMm * PX_PER_MM), 1.5) : Math.min(available / (pageWidthMm * PX_PER_MM), 5);
  const zoomValue = zoom === "fit" ? Math.max(Math.floor(fitZoom * 20) / 20, 0.1) : zoom;
  const zoomChoices: number[] = mode === "sheet" ? [0.5, 1, 2] : [1, 2, 3, 4];

  function save(asNew: boolean) {
    setMessage(null);
    const targetName = asNew ? newName : name;
    startTransition(async () => {
      const result = await saveLabelTemplate(asNew ? null : templateId, targetName, spec);
      if ("error" in result) {
        setMessage({ kind: "error", text: result.error });
        return;
      }
      setTemplateId(result.id);
      setName(targetName.trim());
      setNewName("");
      setMessage({ kind: "ok", text: asNew ? `Saved as a new template “${targetName.trim()}”.` : "Template saved." });
      router.refresh();
    });
  }

  function remove() {
    if (!selected) return;
    if (!window.confirm(`Delete the template “${selected.name}”? Labels already printed are not affected.`)) return;
    setMessage(null);
    startTransition(async () => {
      const result = await deleteLabelTemplate(selected.id);
      if ("error" in result) {
        setMessage({ kind: "error", text: result.error });
        return;
      }
      setTemplateId(CUSTOM);
      setMessage({ kind: "ok", text: "Template deleted. The size is still loaded below as a one-off custom size." });
      router.refresh();
    });
  }

  const pageSizeText = mode === "sheet" ? "A4 (210 × 297 mm)" : `${effectiveSpec.widthMm} × ${effectiveSpec.heightMm} mm`;
  const pageCss =
    mode === "sheet"
      ? `@page { size: ${A4.widthMm}mm ${A4.heightMm}mm; margin: 0; }`
      : `@page { size: ${effectiveSpec.widthMm}mm ${effectiveSpec.heightMm}mm; margin: 0; }`;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start">
      {/* ---------- Preview (first on a phone, right-hand column on desktop) ---------- */}
      <section aria-labelledby="label-preview-title" className="card min-w-0 lg:sticky lg:top-20 lg:order-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="label-preview-title" className="section-title">
            Preview
          </h2>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Preview zoom">
            <button type="button" onClick={() => setZoom("fit")} aria-pressed={zoom === "fit"} className={`btn px-3 py-1.5 text-xs ${zoom === "fit" ? "bg-ink-900 text-white" : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}>
              Fit
            </button>
            {zoomChoices.map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                aria-pressed={zoom === z}
                className={`btn px-3 py-1.5 text-xs ${zoom === z ? "bg-ink-900 text-white" : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}
              >
                {z === 1 ? "Actual size" : `${z * 100}%`}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-2 text-sm text-stone-600" data-testid="zoom-indicator">
          {Math.abs(zoomValue - 1) < 0.005 ? (
            <>
              <span className="font-semibold text-ink-900">Shown at actual size.</span> Screens vary slightly; the print itself is exact.
            </>
          ) : (
            <>
              Shown at <span className="font-semibold text-ink-900">{Math.round(zoomValue * 100)}%</span> of actual size.
            </>
          )}{" "}
          Each page prints at exactly <span className="font-semibold text-ink-900">{pageSizeText}</span>.
        </p>

        <div ref={paneRef} className="mt-3 overflow-auto rounded-xl border border-stone-200 bg-stone-100 p-4" data-testid="label-preview">
          {mounted && (
            <>
              {/* A real 10 mm, drawn at the preview's zoom, to judge size against. */}
              <div className="mb-3 flex items-end gap-2 text-xs text-stone-600" aria-hidden="true">
                <div style={{ width: `${10 * PX_PER_MM * zoomValue}px` }} className="h-2 border-x-2 border-b-2 border-stone-500" />
                10 mm
              </div>

              {mode === "roll" ? (
                <div className="flex flex-wrap items-start gap-4">
                  {previewItems.slice(0, PREVIEW_LABELS).map((item) => (
                    <div key={item.sku} className="shadow-card ring-1 ring-stone-300">
                      <Scaled widthMm={effectiveSpec.widthMm} heightMm={effectiveSpec.heightMm} zoom={zoomValue}>
                        <LabelView spec={effectiveSpec} item={item} businessName={businessName} printerDpi={dpi} guides />
                      </Scaled>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="shadow-card ring-1 ring-stone-300" style={{ width: "fit-content" }}>
                  <Scaled widthMm={A4.widthMm} heightMm={A4.heightMm} zoom={zoomValue}>
                    <SheetView spec={effectiveSpec} sheet={sheet} cells={sheetPages[shownSheetPage] ?? []} businessName={businessName} guides outline={outline} />
                  </Scaled>
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
          {mode === "roll" ? (
            <p>
              {hasItems
                ? previewItems.length > PREVIEW_LABELS
                  ? `Showing the first ${PREVIEW_LABELS} of ${previewItems.length} items — all of them print.`
                  : `${previewItems.length} item${previewItems.length === 1 ? "" : "s"} shown.`
                : "Sample item — select items in Inventory to print real labels."}
              {effectiveSpec.twoPanel && " Hatched areas are the tag's neck and tail: nothing prints there."}
            </p>
          ) : (
            <>
              <p>
                Sheet {shownSheetPage + 1} of {sheetPages.length} · {perSheet} labels per sheet. Dashed boxes are a guide and do not print
                {outline ? " (the solid outlines do)" : ""}.
              </p>
              {sheetPages.length > 1 && (
                <div className="flex gap-1">
                  <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={shownSheetPage === 0} onClick={() => setSheetPage(shownSheetPage - 1)}>
                    Previous sheet
                  </button>
                  <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={shownSheetPage >= sheetPages.length - 1} onClick={() => setSheetPage(shownSheetPage + 1)}>
                    Next sheet
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-4 space-y-2" role="status" aria-live="polite" data-testid="label-warnings">
          {!scan.ok && geo.qr.w > 0 && (
            <Notice tone="warning">
              This QR may not scan. It prints {round1(printedQrMm)} mm wide, so each of its {worstModules} squares is only{" "}
              {round2(scan.moduleMm)} mm (phones need about {MIN_MODULE_MM} mm, and at least {MIN_QR_MM} mm overall). Make the QR at
              least <span className="font-semibold">{scan.minQrMm} mm</span>. You can still print.
            </Notice>
          )}
          {qrShrunk && (
            <Notice tone="warning">
              A {effectiveSpec.qrSizeMm} mm QR does not fit this {effectiveSpec.twoPanel ? "panel" : "label"} with a {effectiveSpec.paddingMm} mm margin, so it prints at{" "}
              {round1(geo.qr.w)} mm.
            </Notice>
          )}
          {noTextRoom && <Notice tone="warning">The QR leaves no room for text on this label. Make the label bigger, the QR smaller, or untick the text fields.</Notice>}
          {!noTextRoom && maxLines > 0 && fontPt < effectiveSpec.fontSizePt - 0.01 && fontPt >= MIN_FONT_PT && (
            <Notice tone="info">
              {maxLines} lines do not fit at {effectiveSpec.fontSizePt} pt, so the text prints at {round1(fontPt)} pt.
            </Notice>
          )}
          {!noTextRoom && maxLines > 0 && fontPt < MIN_FONT_PT && (
            <Notice tone="warning">
              {maxLines} lines only fit at {round1(fontPt)} pt, which is too small to read. Untick some fields or use a taller label.
            </Notice>
          )}
          {overflowText && <Notice tone="warning">{overflowText}</Notice>}
          {tooMany && (
            <Notice tone="warning">
              {requestedLabels} labels is more than one print job can hold — only the first {MAX_LABELS_PER_JOB} will print. Lower the copies or print in two batches.
            </Notice>
          )}
        </div>

        <div className="mt-4 border-t border-stone-100 pt-4">
          <button type="button" className="btn-primary w-full py-3 text-base sm:w-auto" disabled={!hasItems} onClick={() => window.print()} data-testid="print-labels">
            <Printer size={18} aria-hidden="true" />
            {hasItems ? `Print ${jobLabels.length} label${jobLabels.length === 1 ? "" : "s"}` : "Print"}
          </button>
          {!hasItems && (
            <p className="mt-2 text-sm text-stone-600">
              Nothing to print yet.{" "}
              <Link href="/inventory" className="font-medium text-brand-700 underline">
                Tick items in Inventory
              </Link>{" "}
              and choose Print labels.
            </p>
          )}
          <p className="mt-2 text-xs text-stone-600">
            In the print window pick your {mode === "sheet" ? "printer" : "label printer"}, set paper size to {pageSizeText}, margins to <span className="font-medium">None</span> and scale to{" "}
            <span className="font-medium">100%</span>. Any other scale changes the printed size.
          </p>
        </div>
      </section>

      {/* ---------- Settings ---------- */}
      <div className="min-w-0 space-y-4 lg:order-1">
        {missingCount > 0 && (
          <Notice tone="warning">
            {missingCount} selected item{missingCount === 1 ? " was" : "s were"} not found (deleted, or the link is out of date) and {missingCount === 1 ? "is" : "are"} left out.
          </Notice>
        )}

        <section className="card" aria-labelledby="label-items-title">
          <h2 id="label-items-title" className="section-title">
            Items
          </h2>
          {hasItems ? (
            <>
              <ul className="mt-2 max-h-48 divide-y divide-stone-100 overflow-y-auto">
                {items.map((item) => (
                  <li key={item.sku} className="flex items-center justify-between gap-2 py-1">
                    <span className="min-w-0 truncate text-sm">
                      <span className="font-medium text-ink-900">{item.sku}</span> <span className="text-stone-600">{item.name}</span>
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-ink-900"
                        aria-label={`Remove ${item.sku} from this print`}
                        onClick={() => setItems((current) => current.filter((i) => i.sku !== item.sku))}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 max-w-[10rem]">
                <NumberField label="Copies of each" unit="" value={copies} onChange={(v) => setCopies(Math.round(v))} min={1} max={100} step={1} />
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-stone-600">No items selected — the preview uses a sample item so you can set up a size.</p>
          )}
        </section>

        <section className="card space-y-4" aria-labelledby="label-size-title">
          <h2 id="label-size-title" className="section-title">
            Label size &amp; layout
          </h2>

          <div>
            <label htmlFor="label-template" className="label">
              Template
            </label>
            <select id="label-template" className="input" value={templateId} onChange={(e) => chooseTemplate(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              <option value={CUSTOM}>Custom size (not saved)</option>
            </select>
            <p className="mt-1 text-xs text-stone-600">
              {templateId === CUSTOM
                ? "A one-off size for this print. Type your label's real measurements below."
                : dirty
                  ? "Edited — these changes apply to this print only until the template is saved."
                  : "Every measurement below can be changed to match your label stock."}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Width" value={spec.widthMm} onChange={(v) => update("widthMm", v)} min={8} max={300} />
            <NumberField label="Height" value={spec.heightMm} onChange={(v) => update("heightMm", v)} min={5} max={300} />
            <NumberField label="QR size" value={spec.qrSizeMm} onChange={(v) => update("qrSizeMm", v)} min={4} max={150} help="Black edge to black edge." />
            <NumberField label="Margin inside label" value={spec.paddingMm} onChange={(v) => update("paddingMm", v)} min={0} max={20} step={0.25} />
            <NumberField label="Text size" unit="pt" value={spec.fontSizePt} onChange={(v) => update("fontSizePt", v)} min={3} max={36} />
            <div>
              <label htmlFor="label-layout" className="label">
                QR position
              </label>
              <select
                id="label-layout"
                className="input"
                value={spec.layout}
                disabled={spec.twoPanel}
                onChange={(e) => update("layout", e.target.value === "QR_TOP" ? "QR_TOP" : "QR_LEFT")}
              >
                <option value="QR_LEFT">QR on the left</option>
                <option value="QR_TOP">QR on top</option>
              </select>
              {spec.twoPanel && <p className="mt-1 text-xs text-stone-500">Two-panel tags always put the QR on the first panel.</p>}
            </div>
          </div>

          <fieldset className="rounded-xl border border-stone-200 p-3">
            <legend className="px-1 text-xs font-medium text-stone-600">Jewellery tag</legend>
            <Tick
              label="Two-panel tag (dumbbell / rat-tail)"
              note="QR on one panel, text on the other, nothing printed on the neck between them."
              checked={spec.twoPanel}
              onChange={(checked) => {
                setMessage(null);
                setSpec((current) => ({
                  ...current,
                  twoPanel: checked,
                  panelWidthMm: checked ? (current.panelWidthMm ?? Math.max(5, Math.floor(current.widthMm / 3))) : current.panelWidthMm,
                  panelGapMm: checked ? (current.panelGapMm ?? Math.max(0, Math.floor(current.widthMm / 4))) : current.panelGapMm,
                }));
              }}
            />
            {spec.twoPanel && (
              <div className="mt-2 grid grid-cols-2 gap-3">
                <NumberField label="Panel width" value={spec.panelWidthMm ?? 20} onChange={(v) => update("panelWidthMm", v)} min={5} max={150} />
                <NumberField label="Gap between panels" value={spec.panelGapMm ?? 10} onChange={(v) => update("panelGapMm", v)} min={0} max={200} help="Non-printing." />
              </div>
            )}
            {spec.twoPanel && (spec.panelWidthMm ?? 0) * 2 + (spec.panelGapMm ?? 0) > spec.widthMm + 1e-6 && (
              <div className="mt-2">
                <Notice tone="warning">
                  Two {spec.panelWidthMm} mm panels plus a {spec.panelGapMm} mm gap are wider than the {spec.widthMm} mm tag — the second panel is cut short.
                </Notice>
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend className="label">What prints on the label</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2">
              <Tick label="Business name" checked={spec.showBusinessName} onChange={(c) => update("showBusinessName", c)} />
              <Tick label="Item name" checked={spec.showItemName} onChange={(c) => update("showItemName", c)} />
              <Tick label="SKU" checked={spec.showSku} onChange={(c) => update("showSku", c)} />
              <Tick label="Gemstone type" checked={spec.showGemstoneType} onChange={(c) => update("showGemstoneType", c)} />
              <Tick label="Carat weight" checked={spec.showCaratWeight} onChange={(c) => update("showCaratWeight", c)} />
              <Tick label="Colour, origin, treatment" checked={spec.showGemDetails} onChange={(c) => update("showGemDetails", c)} />
              <Tick label="Metal / purity" checked={spec.showMetal} onChange={(c) => update("showMetal", c)} />
              <Tick
                label="Price"
                checked={spec.showPrice && priceAvailable}
                disabled={!priceAvailable}
                note={priceAvailable ? undefined : "Your role can't see selling prices, so they can't be printed."}
                onChange={(c) => update("showPrice", c)}
              />
            </div>
            <p className="mt-1 text-xs text-stone-600">The QR always prints. A field that is empty for an item is simply left off its label.</p>
          </fieldset>

          {message && (
            <p role={message.kind === "error" ? "alert" : "status"} className={`flex items-start gap-2 text-sm font-medium ${message.kind === "error" ? "text-red-700" : "text-emerald-800"}`}>
              {message.kind === "error" ? <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> : <CheckCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />}
              {message.text}
            </p>
          )}

          {canManage ? (
            <div className="space-y-3 border-t border-stone-100 pt-4">
              {selected && (
                <div>
                  <label htmlFor="label-template-name" className="label">
                    Template name
                  </label>
                  <input id="label-template-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="btn-primary" disabled={pending || !dirty} onClick={() => save(false)}>
                      {pending ? "Saving…" : "Save changes"}
                    </button>
                    <button type="button" className="btn-danger" disabled={pending} onClick={remove}>
                      <Trash size={16} aria-hidden="true" />
                      Delete template
                    </button>
                  </div>
                </div>
              )}
              <div>
                <label htmlFor="label-new-template-name" className="label">
                  Save this size as a new template
                </label>
                <div className="flex gap-2">
                  <input id="label-new-template-name" className="input" value={newName} maxLength={60} placeholder="e.g. Ring tag 25 × 10 mm" onChange={(e) => setNewName(e.target.value)} />
                  <button type="button" className="btn-secondary shrink-0" disabled={pending || newName.trim() === ""} onClick={() => save(true)}>
                    Save as new
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <p className="border-t border-stone-100 pt-3 text-xs text-stone-600">
              Changes here apply to this print only. Saved templates are managed by an Owner, Admin or Branch Manager.
            </p>
          )}
        </section>

        <section className="card space-y-3" aria-labelledby="label-output-title">
          <h2 id="label-output-title" className="section-title">
            Printer
          </h2>
          <fieldset>
            <legend className="sr-only">Output</legend>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-stone-50">
              <input type="radio" name="label-mode" className="h-5 w-5 border-stone-300 text-brand-600 focus:ring-brand-500" checked={mode === "roll"} onChange={() => setMode("roll")} />
              <span>
                Label printer (roll)
                <span className="block text-xs text-stone-500">One label per page, the page is exactly the label size.</span>
              </span>
            </label>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-stone-50">
              <input type="radio" name="label-mode" className="h-5 w-5 border-stone-300 text-brand-600 focus:ring-brand-500" checked={mode === "sheet"} onChange={() => setMode("sheet")} />
              <span>
                A4 sticker sheet
                <span className="block text-xs text-stone-500">A grid of labels on an ordinary office printer.</span>
              </span>
            </label>
          </fieldset>

          {mode === "roll" && (
            <div className="border-t border-stone-100 pt-3">
              <label htmlFor="label-printer-dpi" className="label">
                Printer resolution
              </label>
              <select
                id="label-printer-dpi"
                className="input"
                value={printerDpi ?? ""}
                onChange={(e) => setPrinterDpi(PRINTER_DPI_OPTIONS.find((d) => String(d) === e.target.value) ?? null)}
              >
                <option value="">Not sure — don&apos;t adjust</option>
                <option value="203">203 dpi (8 dots/mm) — most thermal label printers</option>
                <option value="300">300 dpi (12 dots/mm)</option>
                <option value="600">600 dpi (24 dots/mm)</option>
              </select>
              <p className="mt-1 text-xs text-stone-500" data-testid="dpi-note">
                It is on the printer&apos;s box or spec sheet. When set, every square of the QR prints as a whole number of printer dots, which
                is what makes a small code scan reliably.
                {qrSnapped && (
                  <>
                    {" "}
                    For this printer the QR prints at <strong>{round2(printedQrMm)} mm</strong> instead of {round1(geo.qr.w)} mm.
                  </>
                )}
              </p>
            </div>
          )}

          {mode === "sheet" && (
            <div className="space-y-3 border-t border-stone-100 pt-3">
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Columns" unit="" value={sheet.columns} onChange={(v) => setSheet({ ...sheet, columns: Math.round(v) })} min={1} max={30} step={1} />
                <NumberField label="Rows" unit="" value={sheet.rows} onChange={(v) => setSheet({ ...sheet, rows: Math.round(v) })} min={1} max={60} step={1} />
                <NumberField label="Top margin" value={sheet.marginTopMm} onChange={(v) => setSheet({ ...sheet, marginTopMm: v })} min={0} max={100} />
                <NumberField label="Left margin" value={sheet.marginLeftMm} onChange={(v) => setSheet({ ...sheet, marginLeftMm: v })} min={0} max={100} />
                <NumberField label="Gap between columns" value={sheet.gapXMm} onChange={(v) => setSheet({ ...sheet, gapXMm: v })} min={0} max={50} />
                <NumberField label="Gap between rows" value={sheet.gapYMm} onChange={(v) => setSheet({ ...sheet, gapYMm: v })} min={0} max={50} />
              </div>
              <NumberField
                label="Start at position"
                unit=""
                value={Math.min(sheet.startAt, perSheet)}
                onChange={(v) => setSheet({ ...sheet, startAt: Math.round(v) })}
                min={1}
                max={perSheet}
                step={1}
                help="For a partly used sheet: 1 is the top-left sticker, counting across each row."
              />
              <Tick label="Print an outline around each label" note="For testing alignment on plain paper before using a sticker sheet." checked={outline} onChange={setOutline} />
            </div>
          )}
        </section>
      </div>

      {/* ---------- The print job: the only thing that prints from this page ---------- */}
      {mounted &&
        hasItems &&
        createPortal(
          <div data-print-job>
            <style>{pageCss}</style>
            {mode === "roll"
              ? jobLabels.map((item, index) => (
                  <div key={index} className="label-print-page" style={{ width: `${effectiveSpec.widthMm}mm`, height: `${effectiveSpec.heightMm}mm` }}>
                    <LabelView spec={effectiveSpec} item={item} businessName={businessName} printerDpi={dpi} />
                  </div>
                ))
              : sheetPages.map((cells, index) => (
                  <div key={index} className="label-print-page" style={{ width: `${A4.widthMm}mm`, height: `${A4.heightMm}mm` }}>
                    <SheetView spec={effectiveSpec} sheet={sheet} cells={cells} businessName={businessName} outline={outline} />
                  </div>
                ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
