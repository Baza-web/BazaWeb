import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { aiConfigured } from "@/lib/ai";
import { updateBrandVoice } from "./actions";

export default async function BrandVoicePage({
  searchParams,
}: {
  searchParams: Promise<{ brand?: string; error?: string; message?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { brand: brandParam, error, message } = await searchParams;
  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const selectedBrand = brands.find((b) => b.id === brandParam) ?? brands.find((b) => b.name === "Baza Boutique") ?? brands[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Brand Voice</h1>
          <p className="text-sm text-stone-500">
            What the AI assist in the post composer and content ideas reads before writing anything for this brand.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/creative" className="btn-secondary">
            Back to Creative Hub
          </Link>
          {brands.length > 0 && (
            <form action="/creative/brand-voice" className="flex items-end gap-2">
              <select className="input" name="brand" defaultValue={selectedBrand?.id}>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-secondary">
                Switch
              </button>
            </form>
          )}
        </div>
      </div>

      {!aiConfigured() && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
          No AI provider is configured yet (ANTHROPIC_API_KEY or GOOGLE_AI_API_KEY) — this profile is still worth filling
          in now, but the AI draft/idea buttons elsewhere in Creative Hub won&apos;t do anything until one is set. See
          DEPLOY.md.
        </p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}

      {!selectedBrand ? (
        <div className="card text-sm text-stone-500">No brands set up yet.</div>
      ) : (
        <form action={updateBrandVoice.bind(null, selectedBrand.id)} className="card max-w-2xl space-y-4">
          <div>
            <label className="label">Tone</label>
            <input
              className="input"
              name="voiceTone"
              defaultValue={selectedBrand.voiceTone ?? ""}
              placeholder="Warm, elegant, a little playful — never pushy"
            />
          </div>
          <div>
            <label className="label">Audience</label>
            <input
              className="input"
              name="voiceAudience"
              defaultValue={selectedBrand.voiceAudience ?? ""}
              placeholder="Women 25-45 in Colombo buying for special occasions"
            />
          </div>
          <div>
            <label className="label">Do&apos;s and don&apos;ts</label>
            <textarea
              className="input"
              name="voiceGuidelines"
              rows={3}
              defaultValue={selectedBrand.voiceGuidelines ?? ""}
              placeholder="Always mention handcrafting where relevant. Never discount language ('cheap', 'bargain'). Keep emoji to at most one per caption."
            />
          </div>
          <div>
            <label className="label">Words we use</label>
            <p className="mb-1.5 text-xs text-stone-400">Signature words/phrases this brand likes — e.g. &quot;handcrafted&quot;, &quot;heirloom&quot;, &quot;timeless&quot;. The AI works these in naturally, comma-separated.</p>
            <input
              className="input"
              name="voiceLexicon"
              defaultValue={selectedBrand.voiceLexicon ?? ""}
              placeholder="handcrafted, heirloom, timeless, atelier"
            />
          </div>
          <div>
            <label className="label">Words we never use</label>
            <p className="mb-1.5 text-xs text-stone-400">Words/phrases to keep out of every draft, no exceptions — comma-separated.</p>
            <input
              className="input"
              name="voiceBannedWords"
              defaultValue={selectedBrand.voiceBannedWords ?? ""}
              placeholder="cheap, bargain, discount, sale"
            />
          </div>
          <div>
            <label className="label">Example captions</label>
            <p className="mb-1.5 text-xs text-stone-400">2-3 captions this brand has actually posted before — the AI matches their style, never copies them verbatim.</p>
            <textarea
              className="input"
              name="voiceExamples"
              rows={5}
              defaultValue={selectedBrand.voiceExamples ?? ""}
            />
          </div>
          <div>
            <label className="label">Content pillars</label>
            <p className="mb-1.5 text-xs text-stone-400">
              3-5 recurring themes, comma-separated — used by the Content Ideas generator.
            </p>
            <input
              className="input"
              name="contentPillars"
              defaultValue={selectedBrand.contentPillars ?? ""}
              placeholder="New Arrivals, Craftsmanship, Styling Tips, Customer Stories, Promotions"
            />
          </div>
          <div className="flex justify-end pt-2">
            <button type="submit" className="btn-primary">
              Save voice profile
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
