"use client";

import { useCallback, useEffect, useState } from "react";

type Check = { key: string; status: "PASS" | "FAIL" | "REVIEW"; detail: string };
type Run = { id: string; status: string; checksPassed: number; checksFailed: number; summary: { checks?: Check[]; checksReview?: number }; startedAt: string };
type Payload = { runs: Run[]; findings: Array<{ id: string; severity: string; title: string; description: string }>; latest: Run | null };

export default function ZeroTrustCentrePage() {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ status: string; checksPassed: number; checksFailed: number; checksReview: number; checks: Check[] } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/security/zero-trust", { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Unable to load zero-trust centre.");
      setData(json);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function runValidation() {
    setRunning(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/security/zero-trust", { method: "POST" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Validation failed.");
      setResult(json.run);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Validation failed.");
    } finally {
      setRunning(false);
    }
  }

  const checks = result?.checks ?? data?.latest?.summary?.checks ?? [];

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">BAZA GROUP · PHASE 3V</p>
        <h1 className="mt-1 text-2xl font-semibold">Autonomous Security Validation & Zero-Trust Enforcement</h1>
        <p className="mt-2 max-w-3xl text-sm text-stone-600">Validates the signed session, active staff account, tenant identity match and Owner/Admin gate. Database attack simulations and public-route audits remain separate release gates until executed in an isolated test environment.</p>
      <nav className="mt-3 flex flex-wrap gap-3 text-sm"><a className="underline" href="/security/threats">Threat Detection</a><a className="underline" href="/security/audit">Security & RBAC Audit</a><a className="underline" href="/security/zero-trust">Zero-Trust Centre</a><a className="underline" href="/security/release-certification">Phase 3W Release Certification</a></nav></header>

      {error && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
        <div>
          <h2 className="font-semibold">Zero-trust policy validation</h2>
          <p className="text-xs text-stone-500">Read-only policy checks plus an auditable validation run. No live attack traffic is generated.</p>
        </div>
        <button onClick={runValidation} disabled={running} className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-50">{running ? "Validating…" : "Run validation"}</button>
      </section>

      {result && (
        <section className="rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Latest validation: {result.status}</h2>
            <span className="text-xs text-stone-500">{result.checksPassed} passed · {result.checksFailed} failed · {result.checksReview} require review</span>
          </div>
          <div className="mt-3 space-y-2">
            {result.checks.map((check) => (
              <div key={check.key} className="flex flex-wrap items-start justify-between gap-2 border-t pt-2 text-sm">
                <div><b>{check.key}</b><p className="text-xs text-stone-500">{check.detail}</p></div>
                <span className={check.status === "PASS" ? "font-semibold text-emerald-700" : check.status === "FAIL" ? "font-semibold text-red-700" : "font-semibold text-amber-700"}>{check.status}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {loading ? <p className="text-sm text-stone-500">Loading security evidence…</p> : data && (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border p-4"><p className="text-xs text-stone-500">Validation runs</p><p className="mt-1 text-2xl font-semibold">{data.runs.length}</p></div>
            <div className="rounded-xl border p-4"><p className="text-xs text-stone-500">Open security findings</p><p className="mt-1 text-2xl font-semibold">{data.findings.length}</p></div>
            <div className="rounded-xl border p-4"><p className="text-xs text-stone-500">Latest recorded status</p><p className="mt-1 text-2xl font-semibold">{data.latest?.status ?? "Not run"}</p></div>
          </section>

          {!result && checks.length > 0 && (
            <section className="rounded-xl border p-4">
              <h2 className="font-semibold">Latest recorded checks</h2>
              <div className="mt-3 space-y-2">{checks.map((check) => <div key={check.key} className="flex flex-wrap justify-between gap-2 border-t pt-2 text-sm"><span>{check.key}</span><b>{check.status}</b></div>)}</div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Open security findings</h2>
            {data.findings.length === 0 ? <p className="rounded-xl border p-4 text-sm text-stone-500">No open security findings recorded for this business.</p> : data.findings.map((finding) => <article key={finding.id} className="rounded-xl border p-4"><div className="flex justify-between gap-2"><b>{finding.title}</b><span className="text-xs">{finding.severity}</span></div><p className="mt-1 text-sm text-stone-600">{finding.description}</p></article>)}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Validation history</h2>
            {data.runs.length === 0 ? <p className="text-sm text-stone-500">No validation runs yet.</p> : data.runs.map((run) => <div key={run.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm"><span>{new Date(run.startedAt).toLocaleString()}</span><b>{run.status} · {run.checksPassed} passed / {run.checksFailed} failed</b></div>)}
          </section>
        </>
      )}
    </main>
  );
}
