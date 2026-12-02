import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub, canManageStaff } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { updateBlogPost, approveBlogPost, deleteBlogPost } from "../actions";

function toLocalInput(d: Date | null) {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default async function BlogPostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const { id } = await params;

  const post = await db.blogPost.findUnique({ where: { id }, include: { brand: true, createdBy: true, approvedBy: true } });
  if (!post) notFound();

  const isManager = canManageStaff(session.roles);
  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-stone-500">{post.brand.name}</p>
          <h1 className="page-title">{post.title}</h1>
          <p className="text-sm text-stone-500">Written by {post.createdBy.name}</p>
        </div>
        <Link href="/creative/blog" className="btn-secondary">
          Back
        </Link>
      </div>

      <div className="card">
        <h2 className="mb-2 font-medium">WordPress auto-publish</h2>
        {post.publishedAt ? (
          <p className="text-sm text-green-700">Published to WordPress {formatDateTime(post.publishedAt)}.</p>
        ) : !post.scheduledAt ? (
          <p className="text-sm text-stone-500">Still a draft — set a scheduled date below to queue it for publishing.</p>
        ) : post.approvedById ? (
          <p className="text-sm text-stone-600">
            Approved by {post.approvedBy?.name} on {formatDateTime(post.approvedAt!)} — will publish automatically once its
            scheduled time arrives.
          </p>
        ) : (
          <p className="text-sm text-amber-700">Waiting on Owner/Admin approval before it can auto-publish.</p>
        )}
        {post.publishError && <p className="mt-2 text-sm text-red-700">Last attempt failed: {post.publishError}</p>}
        {isManager && post.scheduledAt && !post.approvedById && !post.publishedAt && (
          <form action={approveBlogPost.bind(null, post.id)} className="mt-3">
            <button type="submit" className="btn-primary text-sm">
              Approve for auto-publish
            </button>
          </form>
        )}
      </div>

      {post.featuredImage && (
        <div className="card">
          <h2 className="mb-3 font-medium">Featured image</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.featuredImage} alt="" className="aspect-video w-full rounded-lg object-cover" />
        </div>
      )}

      <div className="card">
        <h2 className="mb-3 font-medium">Edit details</h2>
        <form action={updateBlogPost.bind(null, post.id)} className="space-y-4">
          <div>
            <label className="label">Brand</label>
            <select className="input" name="brandId" defaultValue={post.brandId}>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Title</label>
            <input className="input" name="title" defaultValue={post.title} required />
          </div>
          <div>
            <label className="label">Excerpt</label>
            <textarea className="input" name="excerpt" rows={2} defaultValue={post.excerpt ?? ""} />
          </div>
          <div>
            <label className="label">Body</label>
            <textarea className="input font-mono text-sm" name="bodyHtml" rows={14} required defaultValue={post.bodyHtml} />
          </div>
          <div>
            <label className="label">Replace featured image</label>
            <input className="input" name="featuredImage" type="file" accept="image/*" />
          </div>
          <div>
            <label className="label">Scheduled date & time</label>
            <input className="input" name="scheduledAt" type="datetime-local" defaultValue={toLocalInput(post.scheduledAt)} />
          </div>
          {post.approvedById && !post.publishedAt && (
            <p className="text-xs text-amber-700">Saving will clear the existing approval — it&apos;ll need to be approved again.</p>
          )}
          <button type="submit" className="btn-primary">
            Save changes
          </button>
        </form>
      </div>

      <form action={deleteBlogPost.bind(null, post.id)}>
        <button type="submit" className="text-sm text-red-600 hover:underline">
          Delete this post
        </button>
      </form>
    </div>
  );
}
