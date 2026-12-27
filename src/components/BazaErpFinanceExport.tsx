"use client";

import { useState } from "react";

type ControlTotal = { recordType: string; businessUnit: string; currency: string; recordCount: number; totalAmountMinor: number };
type Result = { delivered: boolean; batchId: string; recordCount: number; controlTotals: ControlTotal[]; receiver?: { accepted?: boolean; duplicate?: boolean; acceptedCount?: number; duplicateCount?: number }; error?: string; receiverStatus?: number };

const today = new Date();
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

export function BazaErpFinanceExport() {
  const [from, setFrom] = useState(iso(monthStart));
  const [to, setTo] = useState(iso(today));
  const [includeStockSnapshot, setIncludeStockSnapshot] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  async function exportAndSend() {
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/integrations/baza-erp/finance-export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from, to, includeStockSnapshot }),
      });
      const data = await response.json() as Result;
      if (!response.ok) throw new Error(data.error || "Finance export failed.");
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Finance export failed.");
    } finally { setBusy(false); }
  }

  const money = (minor: number, currency: string) => new Intl.NumberFormat("en-LK", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);

  return <section className="card space-y-4 print:hidden">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Baza Group · Phase 3O.29</p>
      <h2 className="mt-1 text-lg font-semibold text-ink-900">Baza ERP → Group Finance Export</h2>
      <p className="mt-1 text-sm text-stone-600">Create a signed, read-only export of sales, received payments and expenses. Optionally include a current inventory valuation snapshot.</p>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm"><span className="label">From</span><input className="input" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
      <label className="text-sm"><span className="label">To</span><input className="input" type="date" value={to} min={from} max={iso(today)} onChange={e => setTo(e.target.value)} /></label>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={includeStockSnapshot} onChange={e => setIncludeStockSnapshot(e.target.checked)} /> Include current stock valuation snapshot</label>
      <button type="button" className="btn-primary" disabled={busy || !from || !to || from > to} onClick={exportAndSend}>{busy ? "Exporting and sending…" : "Generate & send signed batch"}</button>
    </div>
    <p className="text-xs text-stone-500">The date range applies to transactions. Inventory is a point-in-time snapshot, not historical stock movement. Each batch is limited to 1,000 records. Refunds are not exported because this Baza ERP schema has no dedicated refund transaction model.</p>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {result && <div className="space-y-3 rounded-lg border border-green-200 bg-green-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm text-green-900">Batch delivered to Sell Anything</b><span className="text-xs text-green-800">{result.recordCount} source records</span></div>
      <p className="break-all font-mono text-xs text-green-900">Batch ID: {result.batchId}</p>
      <p className="text-xs text-green-900">Receiver accepted {result.receiver?.acceptedCount ?? 0}; duplicate records skipped {result.receiver?.duplicateCount ?? 0}. Source totals were validated before receipt.</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-green-200 text-left"><th className="py-2">Record type</th><th>Business unit</th><th>Count</th><th className="text-right">Control total</th></tr></thead><tbody>{result.controlTotals.map((row,i)=><tr className="border-b border-green-100" key={row.recordType+"-"+row.businessUnit+"-"+i}><td className="py-2">{row.recordType}</td><td>{row.businessUnit}</td><td>{row.recordCount}</td><td className="text-right">{money(row.totalAmountMinor,row.currency)}</td></tr>)}</tbody></table></div>
    </div>}
  </section>;
}
