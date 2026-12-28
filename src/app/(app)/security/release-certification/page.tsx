"use client";

import { useCallback, useEffect, useState } from "react";

type Scenario = { id: string; operation: string; description: string; passed: boolean; evidence: string };
type Check = { key: string; label: string; status: "PASS" | "REVIEW" };
type Result = {
  runId: string;
  simulation: { status: string; scenarios: Scenario[]; checksPassed: number; checksFailed: number; limitation: string };
  certification: { status: string; checks: Check[]; checksPassed: number; checksReview: number };
  releaseBlocked: boolean;
};
type History = { latest: { id: string; status: string; startedAt: string; summary: any } | null; runs: Array<{ id: string; status: string; startedAt: string; checksPassed: number; checksFailed: number }> };

export default function SecurityReleaseCertificationPage() {
  const [history, setHistory] = useState<History | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/security/release-certification", { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Unable to load security release evidence.");
      setHistory(json);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function runSimulation() {
    setRunning(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/security/release-certification", { method: "POST" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Attack simulation failed.");
      setResult(json);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Simulation failed.");
    } finally {
      setRunning(false);
    }
  }

  const scenarios = result?.simulation.scenarios ?? [];
  const checks = result?.certification.checks ?? [];

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">BAZA GROUP · PHASE 3W</p>
        <h1 className="mt-1 text-2xl font-semibold">Cross-Tenant Attack Simulation & Security Release Certification</h1>
        <p className="mt-2 max-w-3xl text-sm text-stone-600">Runs synthetic attacker-versus-victim tenant scenarios against the exact tenant-scope transformation used by the Prisma extension. Release certification remains blocked until independent CI, live two-tenant integration, session, public-route and staging evidence is recorded.</p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
        <div>
          <h2 className="font-semibold">Synthetic cross-tenant attack simulation</h2>
          <p className="text-xs text-stone-500">Uses synthetic tenant and record IDs. No customer data or production records are accessed or changed.</p>
        </div>
        <button onClick={runSimulation} disabled={running} className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-50">{running ? "Running simulation…" : "Run attack simulation"}</button>
      </section>

      {result && (
        <>
          <section className="rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Simulation result: {result.simulation.status}</h2>
              <span className="text-xs text-stone-500">{result.simulation.checksPassed} passed · {result.simulation.checksFailed} failed</span>
            </div>
            <div className="mt-3 space-y-3">
              {scenarios.map((scenario) => (
                <div key={scenario.id} className="flex flex-wrap items-start justify-between gap-2 border-t pt-3 text-sm">
                  <div className="min-w-0 flex-1"><b>{scenario.id}</b><p className="text-xs text-stone-500">{scenario.description}</p><p className="mt-1 text-xs text-stone-600">{scenario.evidence}</p></div>
                  <b className={scenario.passed ? "text-emerald-700" : "text-red-700"}>{scenario.passed ? "PASS" : "FAIL"}</b>
                </div>
              ))}
            </div>
            <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{result.simulation.limitation}</p>
          </section>

          <section className="rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Security release certification: {result.certification.status}</h2>
              <b className="text-sm text-red-700">{result.releaseBlocked ? "RELEASE BLOCKED" : "CERTIFIED"}</b>
            </div>
            <p className="mt-1 text-xs text-stone-500">{result.certification.checksPassed} gates evidenced · {result.certification.checksReview} gates awaiting evidence</p>
            <div className="mt-3 space-y-2">{checks.map((check) => <div key={check.key} className="flex flex-wrap justify-between gap-2 border-t pt-2 text-sm"><span>{check.label}</span><b className={check.status === "PASS" ? "text-emerald-700" : "text-amber-700"}>{check.status}</b></div>)}</div>
          </section>
        </>
      )}

      {loading ? <p className="text-sm text-stone-500">Loading release evidence…</p> : history && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Security validation history</h2>
          {history.runs.length === 0 ? <p className="rounded-xl border p-4 text-sm text-stone-500">No Phase 3W simulations recorded yet.</p> : history.runs.map((run) => (
            <div key={run.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-sm">
              <span>{new Date(run.startedAt).toLocaleString()}</span>
              <b>{run.status} · {run.checksPassed} passed / {run.checksFailed} failed</b>
            </div>
          ))}
        </section>
      )}

      <section className="rounded-xl border p-4">
        <h2 className="font-semibold">Certification requirements</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-600">
          <li>Full API route and server-action authorization inventory.</li>
          <li>Successful Prisma validation, migrations, TypeScript, lint, security tests and production build.</li>
          <li>Disposable two-business PostgreSQL tests for cross-tenant read, create, update, delete and upsert.</li>
          <li>Session expiry, revocation, inactive staff and role-change integration tests.</li>
          <li>Signed public webhook, cron and OAuth callback review.</li>
          <li>Staging acceptance, backup restoration and rollback rehearsal.</li>
        </ul>
      </section>
    </main>
  );
}
