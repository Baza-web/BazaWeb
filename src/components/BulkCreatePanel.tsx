"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileDropInput } from "@/components/FileDropInput";

type Row = { rowNumber: number; label: string; errors: string[] };

const MAX_ROWS_SHOWN = 200;

export type ShopifySource<R> = {
  /** Brands under this business with a Shopify store already connected (Creative Hub → Channels). Empty = show a hint instead of the picker. */
  brands: { id: string; name: string; shopDomain: string }[];
  /** Only passed for a company-wide session (Owner/Admin) — Shopify has no concept of this shop's branches, so one must be chosen to assign pulled rows to. */
  branches?: { id: string; name: string }[];
  action: (brandId: string, targetBranchId?: string) => Promise<{ batchId: string | null; rows: R[] } | { error: string }>;
};

export function BulkCreatePanel<R extends Row>({
  templateHref,
  previewAction,
  applyAction,
  discardAction,
  entitySingular,
  entityPlural,
  googleClientId,
  googlePickerApiKey,
  shopify,
}: {
  templateHref: string;
  previewAction: (formData: FormData) => Promise<{ batchId: string | null; rows: R[] } | { error: string }>;
  applyAction: (batchId: string, rowNumbers: number[]) => Promise<{ created: number }>;
  discardAction: (batchId: string) => Promise<void>;
  entitySingular: string;
  entityPlural: string;
  googleClientId?: string;
  googlePickerApiKey?: string;
  shopify?: ShopifySource<R>;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [rows, setRows] = useState<R[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [applyResult, setApplyResult] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [shopifyBrandId, setShopifyBrandId] = useState(shopify?.brands[0]?.id ?? "");
  const [shopifyBranchId, setShopifyBranchId] = useState(shopify?.branches?.[0]?.id ?? "");

  function reset() {
    setBatchId(null);
    setRows([]);
    setSelected(new Set());
    if (fileRef.current) fileRef.current.value = "";
    setResetKey((k) => k + 1);
  }

  function handlePreview() {
    setUploadError(null);
    setApplyResult(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setUploadError(`Choose a .xlsx file first — download the template below, fill it in, then upload it here.`);
      return;
    }
    const fd = new FormData();
    fd.set("file", file);

    startTransition(async () => {
      try {
        const result = await previewAction(fd);
        if ("error" in result) {
          setUploadError(result.error);
          return;
        }
        if (result.rows.length === 0) {
          setUploadError("No rows found in that file.");
          return;
        }
        setBatchId(result.batchId);
        setRows(result.rows);
        setSelected(new Set(result.rows.filter((r) => r.errors.length === 0).map((r) => r.rowNumber)));
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Couldn't read that file.");
      }
    });
  }

  function handleApply() {
    if (!batchId) return;
    startTransition(async () => {
      const result = await applyAction(batchId, Array.from(selected));
      setApplyResult(`Created ${result.created} ${result.created === 1 ? entitySingular : entityPlural}.`);
      reset();
      router.refresh();
    });
  }

  function handleDiscard() {
    if (batchId) startTransition(() => discardAction(batchId));
    reset();
  }

  function handlePullFromShopify() {
    if (!shopify || !shopifyBrandId) return;
    setUploadError(null);
    setApplyResult(null);
    if (shopify.branches && shopify.branches.length > 0 && !shopifyBranchId) {
      setUploadError("Choose a branch to assign these to first.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await shopify.action(shopifyBrandId, shopifyBranchId || undefined);
        if ("error" in result) {
          setUploadError(result.error);
          return;
        }
        if (result.rows.length === 0) {
          setUploadError("No rows came back from Shopify.");
          return;
        }
        setBatchId(result.batchId);
        setRows(result.rows);
        setSelected(new Set(result.rows.filter((r) => r.errors.length === 0).map((r) => r.rowNumber)));
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Couldn't pull from Shopify.");
      }
    });
  }

  function toggleRow(rowNumber: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  }

  if (rows.length > 0) {
    const readyCount = rows.filter((r) => r.errors.length === 0).length;
    const errorCount = rows.length - readyCount;
    const shown = rows.slice(0, MAX_ROWS_SHOWN);
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm text-stone-600">
            {readyCount} {readyCount === 1 ? entitySingular : entityPlural} ready to create
            {errorCount > 0 && `, ${errorCount} row${errorCount === 1 ? "" : "s"} with errors`} ({selected.size} selected)
          </p>
          <button type="button" onClick={handleDiscard} className="btn-secondary text-xs">
            Cancel
          </button>
        </div>
        {rows.length > MAX_ROWS_SHOWN && (
          <p className="text-xs text-stone-400">
            Showing the first {MAX_ROWS_SHOWN} of {rows.length} rows — the rest are included when you create, just not listed here.
          </p>
        )}

        <div className="max-h-[28rem] space-y-2 overflow-y-auto">
          {shown.map((row) => {
            const hasError = row.errors.length > 0;
            return (
              <div
                key={row.rowNumber}
                className={`rounded-lg border p-3 text-sm ${hasError ? "border-red-200 bg-red-50/60" : "border-stone-200"}`}
              >
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border-stone-300"
                    checked={selected.has(row.rowNumber)}
                    disabled={hasError}
                    onChange={() => toggleRow(row.rowNumber)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink-900">{row.label}</p>
                    {row.errors.map((e, i) => (
                      <p key={i} className="text-xs text-red-600">
                        {e}
                      </p>
                    ))}
                  </div>
                </label>
              </div>
            );
          })}
        </div>

        <button type="button" onClick={handleApply} disabled={isPending || selected.size === 0} className="btn-primary">
          {isPending ? "Creating…" : `Create ${selected.size} ${selected.size === 1 ? entitySingular : entityPlural}`}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <a href={templateHref} className="btn-secondary inline-flex w-fit text-xs">
        Download template
      </a>
      <div>
        <label className="label">Filled-in .xlsx file</label>
        <FileDropInput
          key={resetKey}
          ref={fileRef}
          name="file"
          accept=".xlsx"
          googleClientId={googleClientId}
          googlePickerApiKey={googlePickerApiKey}
        />
        <p className="mt-1 text-xs text-stone-400">
          Download the template above, add one row per new {entitySingular}, then upload it here.
        </p>
      </div>
      {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
      {applyResult && <p className="text-xs text-green-700">{applyResult}</p>}
      <button type="button" onClick={handlePreview} disabled={isPending} className="btn-primary">
        {isPending ? "Reading…" : "Preview"}
      </button>

      {shopify && (
        <div className="space-y-3 border-t border-stone-200 pt-3">
          <label className="label">Or pull from Shopify</label>
          {shopify.brands.length === 0 ? (
            <p className="text-xs text-stone-400">
              No brand has a Shopify store connected yet — connect one from{" "}
              <a href="/creative/channels" className="text-brand-700 hover:underline">
                Creative Hub → Channels
              </a>
              , then come back here.
            </p>
          ) : (
            <div className="space-y-2">
              {shopify.brands.length > 1 && (
                <select className="input" value={shopifyBrandId} onChange={(e) => setShopifyBrandId(e.target.value)}>
                  {shopify.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.shopDomain})
                    </option>
                  ))}
                </select>
              )}
              {shopify.brands.length === 1 && (
                <p className="text-xs text-stone-500">Store: {shopify.brands[0].shopDomain}</p>
              )}
              {shopify.branches && shopify.branches.length > 0 && (
                <select className="input" value={shopifyBranchId} onChange={(e) => setShopifyBranchId(e.target.value)}>
                  <option value="">Assign to branch…</option>
                  {shopify.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" onClick={handlePullFromShopify} disabled={isPending} className="btn-secondary">
                {isPending ? "Pulling…" : "Pull from Shopify"}
              </button>
              <p className="text-xs text-stone-400">
                Fetches every {entityPlural === "items" ? "product" : entitySingular} currently in that store and
                proposes the new ones — existing matches are skipped, same as uploading a file. Doesn&apos;t keep
                syncing afterward; run it again whenever you want the latest from Shopify.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
