import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { createBlogPost } from "../actions";

export default async function NewBlogPostPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { brand: brandParam } = await searchParams;
  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const selectedBrand = brands.find((b) => b.id === brandParam) ?? brands.find((b) => b.name === "Baza Boutique") ?? brands[0];

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="page-title">New Blog Post</h1>
        <Link href="/creative/blog" className="btn-secondary">
          Cancel
        </Link>
      </div>

      <form action={createBlogPost} className="card space-y-4">
        <div>
          <label className="label">Brand</label>
          <select className="input" name="brandId" defaultValue={selectedBrand?.id}>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Title</label>
          <input className="input" name="title" required autoFocus placeholder="Caring for gold jewelry in humid weather" />
        </div>
        <div>
          <label className="label">Excerpt</label>
          <textarea className="input" name="excerpt" rows={2} placeholder="A short teaser shown in post listings…" />
        </div>
        <div>
          <label className="label">Body</label>
          <textarea
            className="input font-mono text-sm"
            name="bodyHtml"
            rows={14}
            required
            placeholder="Write the post here. Basic HTML (<p>, <h2>, <strong>, <a>, <img>) is fine — this is what gets published to WordPress."
          />
          <p className="mt-1 text-xs text-stone-400">
            Plain paragraphs work fine too — WordPress wraps them automatically. Use HTML tags for headings, bold text, or links.
          </p>
        </div>
        <div>
          <label className="label">Featured image</label>
          <input className="input" name="featuredImage" type="file" accept="image/*" />
        </div>
        <div>
          <label className="label">Scheduled date & time</label>
          <input className="input" name="scheduledAt" type="datetime-local" />
          <p className="mt-1 text-xs text-stone-400">Leave blank to save as a draft — you can schedule it later.</p>
        </div>
        <button type="submit" className="btn-primary">
          Save
        </button>
      </form>
    </div>
  );
}
