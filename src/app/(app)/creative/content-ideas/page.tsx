import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { ContentIdeasPanel } from "./ContentIdeasPanel";
import { VideoIdeasPanel } from "./VideoIdeasPanel";

export default async function ContentIdeasPage({
  searchParams,
}: {
  searchParams: Promise<{ brand?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { brand: brandParam } = await searchParams;
  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const selectedBrand = brands.find((b) => b.id === brandParam) ?? brands.find((b) => b.name === "Baza Boutique") ?? brands[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Content Ideas</h1>
          <p className="text-sm text-stone-500">
            Pairs this brand&apos;s content pillars with 8 post formats — a starting point to pick from, not something that gets
            saved anywhere until you turn one into a real post.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/creative" className="btn-secondary">
            Back to Creative Hub
          </Link>
          {brands.length > 0 && (
            <form action="/creative/content-ideas" className="flex items-end gap-2">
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

      {!selectedBrand ? (
        <div className="card text-sm text-stone-500">No brands set up yet.</div>
      ) : (
        <ContentIdeasPanel
          brandId={selectedBrand.id}
          pillarCount={(selectedBrand.contentPillars ?? "").split(",").map((p) => p.trim()).filter(Boolean).length}
        />
      )}

      <VideoIdeasPanel />
    </div>
  );
}
