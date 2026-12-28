import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub, canManageStaff } from "@/lib/rbac";
import { formatDateTime } from "@/lib/utils";
import { updateSocialPost, updateSocialPostStatus, deleteSocialPost, approveSocialPost } from "../../actions";
import { AUTO_PUBLISHABLE_PLATFORMS, AUTO_PUBLISHABLE_PLATFORM_LABELS, STORY_CAPABLE_PLATFORMS } from "@/lib/socialPublish";

const PLATFORM_LABELS: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  PINTEREST: "Pinterest",
  TELEGRAM: "Telegram",
  BLUESKY: "Bluesky",
  TIKTOK: "TikTok",
  WHATSAPP_STATUS: "WhatsApp Status",
  GOOGLE_BUSINESS: "Google Business Profile",
  YOUTUBE: "YouTube",
  OTHER: "Other",
};

function toLocalInput(d: Date | null) {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default async function SocialPostDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const { id } = await params;

  const post = await db.socialPost.findUnique({
    where: { id },
    include: {
      group: { include: { members: true } },
      assignees: true,
      createdBy: true,
      approvedBy: true,
      brand: true,
    },
  });
  if (!post) notFound();

  const isMember = post.group.members.some((m) => m.id === session.staffId);
  const isManager = canManageStaff(session.roles);
  if (!isMember && !isManager) notFound();

  const brands = await db.brand.findMany({ where: { active: true }, orderBy: { name: "asc" } });

  const publishedAt =
    post.publishedToInstagramAt ?? post.publishedToFacebookAt ?? post.publishedToPinterestAt ?? post.publishedToTelegramAt ?? post.publishedToBlueskyAt;
  const isAutoPublishablePlatform = AUTO_PUBLISHABLE_PLATFORMS.includes(
    post.platform as (typeof AUTO_PUBLISHABLE_PLATFORMS)[number],
  );
  const isStoryCapablePlatform = STORY_CAPABLE_PLATFORMS.includes(
    post.platform as (typeof STORY_CAPABLE_PLATFORMS)[number],
  );

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-stone-500">
            {post.group.name} · {post.brand.name} · {PLATFORM_LABELS[post.platform]}
            {post.contentType === "STORY" && (
              <span className="ml-1.5 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                Story
              </span>
            )}
          </p>
          <h1 className="page-title">{post.title}</h1>
          <p className="text-sm text-stone-500">
            Created by {post.createdBy.name}
            {post.assignees.length > 0 ? ` · Assigned to ${post.assignees.map((a) => a.name).join(", ")}` : ""}
          </p>
        </div>
        <Link href="/creative" className="btn-secondary">
          Back
        </Link>
      </div>

      <div className="card">
        <p className="mb-2 text-sm font-medium">Status: {post.status}</p>
        <form action={updateSocialPostStatus.bind(null, post.id)} className="flex gap-2">
          <select className="input max-w-[200px]" name="status" defaultValue={post.status}>
            <option value="IDEA">Idea</option>
            <option value="DRAFTING">Drafting</option>
            <option value="READY">Ready</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="POSTED">Posted</option>
          </select>
          <button type="submit" className="btn-secondary">
            Update
          </button>
        </form>
        {post.postedAt && <p className="mt-2 text-xs text-stone-500">Posted {formatDateTime(post.postedAt)}</p>}
      </div>

      {post.autoPublish && (
        <div className="card">
          <h2 className="mb-2 font-medium">{PLATFORM_LABELS[post.platform]} auto-publish</h2>
          {publishedAt ? (
            <p className="text-sm text-green-700">
              Published to {PLATFORM_LABELS[post.platform]} {formatDateTime(publishedAt)}.
            </p>
          ) : !isAutoPublishablePlatform ? (
            <p className="text-sm text-amber-700">
              Auto-publish only supports {AUTO_PUBLISHABLE_PLATFORMS.map((p) => AUTO_PUBLISHABLE_PLATFORM_LABELS[p]).join(", ")} right
              now — change the platform above to use it.
            </p>
          ) : post.approvedById ? (
            <p className="text-sm text-stone-600">
              Approved by {post.approvedBy?.name} on {formatDateTime(post.approvedAt!)} — will publish automatically
              once its scheduled time arrives.
            </p>
          ) : (
            <p className="text-sm text-amber-700">Waiting on Owner/Admin approval before it can auto-publish.</p>
          )}
          {post.publishError && (
            <p className="mt-2 text-sm text-red-700">Last attempt failed: {post.publishError}</p>
          )}
          {isManager && isAutoPublishablePlatform && !post.approvedById && !publishedAt && (
            <form action={approveSocialPost.bind(null, post.id)} className="mt-3">
              <button type="submit" className="btn-primary text-sm">
                Approve for auto-publish
              </button>
            </form>
          )}
        </div>
      )}

      {post.images.length > 0 && (
        <div className="card">
          <h2 className="mb-3 font-medium">Reference images</h2>
          <div className="grid grid-cols-3 gap-2">
            {post.images.map((img) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={img} src={img} alt="" className="aspect-square rounded-lg object-cover" />
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h2 className="mb-3 font-medium">Edit details</h2>
        <form action={updateSocialPost.bind(null, post.id)} className="space-y-4">
          <div>
            <label className="label">Title</label>
            <input className="input" name="title" defaultValue={post.title} required />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              <label className="label">Platform</label>
              <select className="input" name="platform" defaultValue={post.platform}>
                {Object.entries(PLATFORM_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-stone-400">
                To also post this on another platform, plan a new post from the calendar and pick several at once.
              </p>
            </div>
          </div>
          {isStoryCapablePlatform && (
            <div>
              <label className="label">Post or Story?</label>
              <p className="mb-1.5 text-xs text-stone-400">
                Story only applies to Instagram/Facebook. If you change the platform above to one that doesn&apos;t
                support it, this is ignored.
              </p>
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5 text-sm text-stone-700">
                  <input
                    type="radio"
                    name="contentType"
                    value="POST"
                    defaultChecked={post.contentType === "POST"}
                    className="h-4 w-4 border-stone-300"
                  />
                  Post
                </label>
                <label className="flex items-center gap-1.5 text-sm text-stone-700">
                  <input
                    type="radio"
                    name="contentType"
                    value="STORY"
                    defaultChecked={post.contentType === "STORY"}
                    className="h-4 w-4 border-stone-300"
                  />
                  Story
                </label>
              </div>
            </div>
          )}
          <div>
            <label className="label">Assign to</label>
            {post.group.members.length === 0 ? (
              <p className="text-xs text-stone-400">No one else on this team yet.</p>
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {post.group.members.map((m) => (
                  <label key={m.id} className="flex items-center gap-1.5 text-sm text-stone-700">
                    <input
                      type="checkbox"
                      name="assigneeIds"
                      value={m.id}
                      defaultChecked={post.assignees.some((a) => a.id === m.id)}
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    {m.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="label">Scheduled date & time</label>
            <input
              className="input"
              name="scheduledAt"
              type="datetime-local"
              defaultValue={toLocalInput(post.scheduledAt)}
            />
          </div>
          <div>
            <label className="label">Caption</label>
            <textarea className="input" name="caption" rows={3} defaultValue={post.caption ?? ""} />
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input" name="notes" rows={2} defaultValue={post.notes ?? ""} />
          </div>
          <div>
            <label className="label">Add more images</label>
            <input className="input" name="images" type="file" accept="image/*" multiple />
          </div>
          <label className="flex items-center gap-2 text-sm text-stone-600">
            <input
              type="checkbox"
              name="autoPublish"
              defaultChecked={post.autoPublish}
              className="h-4 w-4 rounded border-stone-300"
            />
            Auto-publish once approved (
            {AUTO_PUBLISHABLE_PLATFORMS.map((p) => AUTO_PUBLISHABLE_PLATFORM_LABELS[p]).join(", ")} posts only)
          </label>
          {post.approvedById && !publishedAt && (
            <p className="text-xs text-amber-700">
              Saving will clear the existing approval — it&apos;ll need to be approved again.
            </p>
          )}
          <button type="submit" className="btn-primary">
            Save changes
          </button>
        </form>
      </div>

      <form action={deleteSocialPost.bind(null, post.id)}>
        <button type="submit" className="text-sm text-red-600 hover:underline">
          Delete this post
        </button>
      </form>
    </div>
  );
}
