"use client";

import { useState } from "react";
import { TOOLS } from "@/lib/tools";

/** The whole system, or only some tools (src/lib/tools.ts). The server action checks the choice again. */
export function ToolChoice({ id, tools }: { id: string; tools: string[] }) {
  const [single, setSingle] = useState(tools.length > 0);
  const row = "flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900";
  return (
    <fieldset>
      <legend className="label">What they get</legend>
      <div className="flex flex-wrap gap-x-6">
        <label className={row}>
          <input type="radio" name="access" value="ALL" checked={!single} onChange={() => setSingle(false)} className="h-5 w-5 border-stone-300" />
          The whole system
        </label>
        <label className={row}>
          <input type="radio" name="access" value="TOOLS" checked={single} onChange={() => setSingle(true)} className="h-5 w-5 border-stone-300" />
          Only these tools
        </label>
      </div>
      {single && (
        <div className="mt-1 grid grid-cols-1 gap-x-6 rounded-lg border border-stone-200 px-4 py-2 sm:grid-cols-2">
          {TOOLS.map((t) => (
            <label key={t.key} className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-sm">
              <input type="checkbox" name="tools" value={t.key} defaultChecked={tools.includes(t.key)} aria-describedby={`${id}-${t.key}`} className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-300" />
              <span>
                <span className="block font-medium text-ink-900">{t.name}</span>
                <span id={`${id}-${t.key}`} className="block text-xs text-stone-600">
                  {t.about}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
