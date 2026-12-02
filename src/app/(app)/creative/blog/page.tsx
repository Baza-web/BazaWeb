import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-stone-100 text-stone-600",
  SCHEDULED: "bg-amber-50 text-amber-700",
  PUBLISHED: "bg-green-50 text-green-700",
};

export default async function BlogPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { brand: brandParam } = await searchParams;
  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const selectedBrand = brands.find((b) => b.id === brandParam) ?? brands.find((b) => b.name === "Baza Boutique") ?? brands[0];

  const posts = selectedBrand
    ? await db.blogPost.findMany({ where: { brandId: selectedBrand.id }, orderBy: { createdAt: "desc" } })
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Blog</h1>
          <p className="text-sm text-stone-500">Long-form posts, published straight to this brand&apos;s connected WordPress site.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/creative" className="btn-secondary">
            Back to Creative Hub
          </Link>
          {brands.length > 0 && (
            <form action="/creative/blog" className="flex items-end gap-2">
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
          {selectedBrand && (
            <Link href={`/creative/blog/new?brand=${selectedBrand.id}`} className="btn-primary">
              New Blog Post
            </Link>
          )}
        </div>
      </div>

      {!selectedBrand ? (
        <div className="card text-sm text-stone-500">No brands set up yet — add one in Brands first.</div>
      ) : posts.length === 0 ? (
        <div className="card text-sm text-stone-500">
          No blog posts yet for {selectedBrand.name}.{" "}
          <Link href={`/creative/blog/new?brand=${selectedBrand.id}`} className="text-brand-700 hover:underline">
            Write the first one
          </Link>
          .
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <Link
              key={post.id}
              href={`/creative/blog/${post.id}`}
              className="card flex items-center gap-4 transition hover:shadow-card-hover"
            >
              {post.featuredImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.featuredImage} alt="" className="h-14 w-20 shrink-0 rounded-lg object-cover" />
              ) : (
                <div className="h-14 w-20 shrink-0 rounded-lg bg-stone-100" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink-900">{post.title}</p>
                <p className="truncate text-xs text-stone-400">{post.excerpt || "No excerpt yet."}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_BADGE[post.status]}`}>
                {post.status === "SCHEDULED" && post.scheduledAt
                  ? `Scheduled · ${formatDateTime(post.scheduledAt)}`
                  : post.status === "PUBLISHED" && post.publishedAt
                    ? `Published ${formatDateTime(post.publishedAt)}`
                    : "Draft"}
              </span>
              {post.publishError && <span className="shrink-0 text-xs font-medium text-red-600">Failed</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
