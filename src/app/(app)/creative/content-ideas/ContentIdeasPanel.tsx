"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { generateIdeas } from "@/app/(app)/creative/actions";

type Idea = { pillar: string; format: string; idea: string };

export function ContentIdeasPanel({ brandId, pillarCount }: { brandId: string; pillarCount: number }) {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, startGenerate] = useTransition();

  function runGenerate() {
    setError(null);
    startGenerate(async () => {
      const result = await generateIdeas(brandId);
      if (result.error) setError(result.error);
      setIdeas(result.ideas ?? null);
    });
  }

  if (pillarCount < 3) {
    return (
      <div className="card text-sm text-stone-500">
        This brand needs at least 3 content pillars first.{" "}
        <Link href={`/creative/brand-voice?brand=${brandId}`} className="text-brand-700 hover:underline">
          Set them in Brand Voice
        </Link>
        , then come back here.
      </div>
    );
  }

  const byPillar = new Map<string, Idea[]>();
  for (const idea of ideas ?? []) {
    const list = byPillar.get(idea.pillar) ?? [];
    list.push(idea);
    byPillar.set(idea.pillar, list);
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={runGenerate} disabled={generating} className="btn-primary">
        {generating ? "Generating…" : ideas ? "Regenerate ideas" : "Generate ideas"}
      </button>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {ideas && (
        <div className="space-y-4">
          {Array.from(byPillar.entries()).map(([pillar, pillarIdeas]) => (
            <div key={pillar} className="card space-y-2">
              <h2 className="section-title">{pillar}</h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pillarIdeas.map((idea, i) => (
                  <div key={i} className="rounded-lg bg-stone-50 p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-brand-700">{idea.format}</p>
                    <p className="mt-1 text-sm text-stone-700">{idea.idea}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
