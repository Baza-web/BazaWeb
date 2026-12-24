"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { CameraScan, type ScanAnswer } from "@/components/CameraScan";
import { Feedback } from "@/components/custody/CustodyForms";
import type { ActionResult } from "@/lib/custodyJobs";
import { matchScan } from "@/lib/boothMath";

export type PickableStone = { id: string; sku: string; name: string; line: string; codes: string[] };

const SHOWN = 100;

/**
 * Tick stones by scanning their labels, typing a stock number or tapping them.
 * Used both to pack for a show and to count the stones back in.
 */
export function StonePicker({ stones, action, mode, doneHref }: { stones: PickableStone[]; action: (ids: string[]) => Promise<ActionResult>; mode: "take" | "back"; doneHref: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<ScanAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const back = mode === "back";

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return stones.filter((s) => {
      const all = `${s.sku} ${s.name} ${s.line}`.toLowerCase();
      return words.every((w) => all.includes(w));
    });
  }, [stones, query]);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function scan(raw: string): ScanAnswer {
    const stone = matchScan(raw, stones);
    let answer: ScanAnswer;
    if (!stone) answer = { ok: false, message: back ? "This label isn't one of the stones still at the booth." : "This label isn't one of the stones in the shop." };
    else {
      const again = picked.has(stone.id);
      const count = picked.size + (again ? 0 : 1);
      setPicked((prev) => new Set(prev).add(stone.id));
      answer = { ok: true, message: `${stone.sku} ${stone.name}: ${again ? "already ticked" : "ticked"}. ${count} so far.` };
    }
    setNotice(answer);
    return answer;
  }

  function onTyped(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim()) return;
    if (scan(query).ok) setQuery("");
  }

  function save() {
    setError(null);
    startSaving(async () => {
      try {
        const result = await action([...picked]);
        if ("error" in result) return setError(result.error);
        router.push(doneHref);
        router.refresh();
      } catch {
        setError("Couldn't reach the server. Check your connection, then refresh this page to see whether it was saved.");
      }
    });
  }

  const count = picked.size;
  const word = count === 1 ? "stone" : "stones";
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <CameraScan onScan={scan} className="btn-primary min-h-[48px] w-full justify-center text-base sm:w-auto" label="Scan labels" />
        <form onSubmit={onTyped} role="search">
          <label className="label" htmlFor="pick-stone">
            Or type a stock number, name or colour
          </label>
          <div className="relative">
            <MagnifyingGlass size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" aria-hidden="true" />
            <input
              id="pick-stone"
              className="input min-h-[44px] pl-10 text-base"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setNotice(null);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="go"
            />
          </div>
          <p className="mt-1 text-xs text-stone-500">Enter ticks an exact stock number. A hand scanner works here too.</p>
        </form>
        {notice && (
          <p role="status" className={`text-sm font-medium ${notice.ok ? "text-emerald-800" : "text-amber-800"}`}>
            {notice.message}
          </p>
        )}
      </div>

      <div className="card !p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-2">
          <p className="text-sm text-stone-600">
            <span className="font-semibold text-ink-900">
              {count} of {stones.length}
            </span>{" "}
            {back ? "counted back" : "chosen"}
          </p>
          <div className="flex gap-1">
            <button
              type="button"
              className="min-h-[44px] px-3 text-sm font-medium text-brand-700 hover:underline"
              onClick={() => setPicked((prev) => new Set([...prev, ...shown.slice(0, SHOWN).map((s) => s.id)]))}
            >
              Tick all shown
            </button>
            {count > 0 && (
              <button type="button" className="min-h-[44px] px-3 text-sm font-medium text-stone-600 hover:underline" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            )}
          </div>
        </div>
        <ul className="divide-y divide-stone-100">
          {shown.slice(0, SHOWN).map((s) => (
            <li key={s.id}>
              <label className={`flex min-h-[56px] cursor-pointer items-center gap-3 px-4 py-2 ${picked.has(s.id) ? "bg-brand-50" : "hover:bg-stone-50"}`}>
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand-600" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                <span className="min-w-0">
                  <span className="block font-medium text-ink-900">{s.name}</span>
                  <span className="block text-sm text-stone-600">
                    {s.sku}
                    {s.line && ` · ${s.line}`}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="px-4 py-8 text-center text-sm text-stone-600">No stone matches &ldquo;{query}&rdquo;.</p>}
        {shown.length > SHOWN && <p className="border-t border-stone-100 px-4 py-3 text-sm text-stone-600">Showing the first {SHOWN} of {shown.length}. Type or scan to find the others.</p>}
      </div>

      <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-stone-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:mx-0 sm:rounded-xl sm:border">
        <Feedback error={error} done={null} />
        <button type="button" className="btn-primary min-h-[48px] w-full justify-center text-base" disabled={count === 0 || saving} onClick={save}>
          {saving ? "Saving…" : count === 0 ? (back ? "Count the stones back in" : "Choose the stones to take") : back ? `Bring ${count} ${word} back to the shop` : `Take ${count} ${word} to the booth`}
        </button>
      </div>
    </div>
  );
}
