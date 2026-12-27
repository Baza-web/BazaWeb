"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type Choice = { id: string; name: string; code?: string; type?: string; email?: string; role?: string; isMain?: boolean };
type Mapping = { debitAccountId: string; creditAccountId: string };
type Payload = { business: { id: string; name: string; slug: string }; config: { branchId: string | null; systemStaffId: string | null; enabled: boolean; allowSettlements: boolean; allowRefunds: boolean; allowCommissions: boolean; allowCreditSales: boolean; accountMappings: Record<string, Mapping> } | null; branches: Choice[]; staff: Choice[]; accounts: Choice[] };
const eventTypes = [
  ["promotion.payment_settled.v1", "Promotion payment settled", "allowSettlements"],
  ["promotion.refunded.v1", "Promotion refund", "allowRefunds"],
  ["marketplace.commission_earned.v1", "Marketplace commission", "allowCommissions"],
  ["wallet.credit_purchased.v1", "Wallet credit purchased", "allowCreditSales"],
] as const;

export default function SellAnythingMappingPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [slug, setSlug] = useState("");
  const [branchId, setBranchId] = useState("");
  const [systemStaffId, setSystemStaffId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [flags, setFlags] = useState({ allowSettlements: false, allowRefunds: false, allowCommissions: false, allowCreditSales: false });
  const [mappings, setMappings] = useState<Record<string, Mapping>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(target = slug) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/platform-admin/sell-anything-config?businessSlug=" + encodeURIComponent(target), { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load mapping.");
      const result = body as Payload;
      setData(result); setSlug(result.business.slug);
      setBranchId(result.config?.branchId || "");
      setSystemStaffId(result.config?.systemStaffId || "");
      setEnabled(result.config?.enabled || false);
      setFlags({ allowSettlements: result.config?.allowSettlements || false, allowRefunds: result.config?.allowRefunds || false, allowCommissions: result.config?.allowCommissions || false, allowCreditSales: result.config?.allowCreditSales || false });
      setMappings(result.config?.accountMappings || {});
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load mapping."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);

  function setMapping(eventType: string, field: keyof Mapping, value: string) {
    setMappings((current) => ({ ...current, [eventType]: { debitAccountId: current[eventType]?.debitAccountId || "", creditAccountId: current[eventType]?.creditAccountId || "", [field]: value } }));
  }
  async function save() {
    if (!data) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/platform-admin/sell-anything-config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessSlug: data.business.slug, branchId: branchId || null, systemStaffId: systemStaffId || null, enabled, ...flags, accountMappings: mappings }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save configuration.");
      setMessage("Mapping configuration saved. Financial processing is still disabled until Phase 2O activation.");
      await load(data.business.slug);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save configuration."); }
    finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-stone-50 px-4 py-8 sm:px-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink-950 p-5 text-white"><div><p className="text-xs uppercase tracking-widest text-amber-300">Baza ERP · Platform Admin</p><h1 className="mt-1 text-2xl font-semibold">Sell Anything business mapping</h1><p className="mt-1 text-sm text-ink-300">Phase 2N · Tenant, branch, system actor and chart-of-accounts mapping</p></div><Link className="text-sm text-ink-200 underline" href="/platform-admin/sell-anything-events">Event inbox</Link></header>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{message}</p>}
      {!data ? <section className="card space-y-3"><p className="text-sm text-stone-600">Loading the server-configured Sell Anything business mapping…</p><button className="btn-primary" disabled={busy} onClick={() => void load()}>Retry</button></section> :
      <>
        <section className="card space-y-4">
          <div><h2 className="section-title">Destination business</h2><p className="text-sm text-stone-500">The receiving ERP business is resolved server-side. Event payloads cannot choose their own tenant.</p></div>
          <div className="rounded-lg border border-stone-200 p-3"><p className="text-xs text-stone-500">Mapped business</p><p className="font-semibold">{data.business.name}</p><code className="text-xs text-stone-500">{data.business.slug}</code></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-medium">ERP branch</span><select className="input" value={branchId} onChange={e => setBranchId(e.target.value)}><option value="">Select branch</option>{data.branches.map(x => <option key={x.id} value={x.id}>{x.name}{x.isMain ? " (Main)" : ""}</option>)}</select></label>
            <label className="space-y-1 text-sm"><span className="font-medium">System staff identity</span><select className="input" value={systemStaffId} onChange={e => setSystemStaffId(e.target.value)}><option value="">Select active staff member</option>{data.staff.map(x => <option key={x.id} value={x.id}>{x.name} · {x.role} · {x.email}</option>)}</select></label>
          </div>
        </section>
        <section className="card space-y-4">
          <div><h2 className="section-title">Event permissions and ledger accounts</h2><p className="text-sm text-stone-500">Select an event type and map its debit and credit accounts. Use accounts from this business only.</p></div>
          {eventTypes.map(([type, label, flag]) => <div key={type} className="space-y-3 rounded-lg border border-stone-200 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={flags[flag]} onChange={e => setFlags(current => ({ ...current, [flag]: e.target.checked }))}/>{label}</label>
            <p className="break-all font-mono text-xs text-stone-400">{type}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs"><span>Debit account</span><select className="input" value={mappings[type]?.debitAccountId || ""} onChange={e => setMapping(type, "debitAccountId", e.target.value)}><option value="">Select debit account</option>{data.accounts.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name} ({a.type})</option>)}</select></label>
              <label className="space-y-1 text-xs"><span>Credit account</span><select className="input" value={mappings[type]?.creditAccountId || ""} onChange={e => setMapping(type, "creditAccountId", e.target.value)}><option value="">Select credit account</option>{data.accounts.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name} ({a.type})</option>)}</select></label>
            </div>
          </div>)}
          <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)}/><span><b>Enable this mapping configuration</b><br/><small>Enabling only marks the mapping ready. It does not post journals or activate payment processing in this phase.</small></span></label>
          <button className="btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save mapping configuration"}</button>
        </section>
      </>}
      <p className="text-xs leading-5 text-stone-500">Phase 2N is configuration only. Phase 2O dry-run processing and Phase 2P reconciliation/retry controls remain gated. No production journal entries are created by this screen.</p>
    </div>
  </main>;
}
