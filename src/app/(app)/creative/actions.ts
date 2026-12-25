"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect, type SessionPayload } from "@/lib/auth";
import { canAccessCreativeHub, canManageStaff } from "@/lib/rbac";
import { notifyStaff } from "@/lib/notifications";
import { saveUploadedImages } from "@/lib/uploads";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { requirePlanFeature } from "@/lib/planLimits";
import { AUTO_PUBLISHABLE_PLATFORMS, AUTO_PUBLISHABLE_PLATFORM_LABELS, autoPublishConfigured } from "@/lib/socialPublish";
import { aiConfigured, draftSocialCaption, generateContentIdeas, CAPTION_FRAMEWORKS, type CaptionFramework, type BrandVoice, type ContentIdea, type CaptionDraft } from "@/lib/ai";

type GroupWithMembers = { id: string; name: string; members: { id: string }[] };

/** A creative team's own members can act inside it; Owner/Admin can act on any team, even ones they don't belong to. */
function canActOnGroup(group: GroupWithMembers, session: SessionPayload) {
  return group.members.some((m) => m.id === session.staffId) || canManageStaff(session.roles);
}

async function requireGroupAccess(groupId: string, session: SessionPayload) {
  const group = await db.staffGroup.findUniqueOrThrow({ where: { id: groupId }, include: { members: true } });
  if (!canActOnGroup(group, session)) throw new Error("Forbidden");
  return group;
}

const messageSchema = z.object({ body: z.string().min(1) });

export async function sendGroupMessage(groupId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  const group = await requireGroupAccess(groupId, session);
  const { body } = messageSchema.parse({ body: formData.get("body") });

  await db.groupMessage.create({
    data: { groupId, senderId: session.staffId, body, businessId: await requireCurrentBusinessId() },
  });

  const notifyIds = group.members.map((m) => m.id).filter((id) => id !== session.staffId);
  await Promise.all(
    notifyIds.map((staffId) =>
      notifyStaff(staffId, "NEW_MESSAGE", `${session.name} in ${group.name}`, body.slice(0, 140), "/creative"),
    ),
  );

  revalidatePath("/creative");
}

const platformSchema = z.enum(["INSTAGRAM", "FACEBOOK", "PINTEREST", "TELEGRAM", "BLUESKY", "TIKTOK", "WHATSAPP_STATUS", "GOOGLE_BUSINESS", "OTHER"]);
const statusSchema = z.enum(["IDEA", "DRAFTING", "READY", "SCHEDULED", "POSTED"]);
const contentTypeSchema = z.enum(["POST", "STORY"]).default("POST");

const postSchema = z.object({
  title: z.string().min(2),
  brandId: z.string().min(1),
  platform: platformSchema,
  contentType: contentTypeSchema,
  caption: z.string().optional(),
  notes: z.string().optional(),
  scheduledAt: z.coerce.date().optional(),
  assigneeIds: z.array(z.string()),
  autoPublish: z.coerce.boolean().optional(),
});

/** Create-only: one or more platforms picked at once become sibling posts, one per platform. */
const createPostSchema = postSchema.omit({ platform: true }).extend({
  platforms: z.array(platformSchema).min(1, "Pick at least one platform."),
});

async function requireActiveBrand(brandId: string) {
  const brand = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
  if (!brand.active) throw new Error("That brand is no longer active.");
  return brand;
}

function emptyToUndefined(value: FormDataEntryValue | null) {
  if (value === null) return undefined;
  const s = String(value);
  return s === "" ? undefined : s;
}

function assertAssigneesInGroup(assigneeIds: string[], group: GroupWithMembers) {
  for (const id of assigneeIds) {
    if (!group.members.some((m) => m.id === id)) {
      throw new Error("That person isn't on this team.");
    }
  }
}

export async function createSocialPost(groupId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  const group = await requireGroupAccess(groupId, session);
  const parsed = createPostSchema.parse({
    title: formData.get("title"),
    brandId: formData.get("brandId"),
    platforms: formData.getAll("platform"),
    contentType: emptyToUndefined(formData.get("contentType")),
    caption: emptyToUndefined(formData.get("caption")),
    notes: emptyToUndefined(formData.get("notes")),
    scheduledAt: emptyToUndefined(formData.get("scheduledAt")),
    assigneeIds: formData.getAll("assigneeIds"),
    autoPublish: formData.get("autoPublish") === "on",
  });
  assertAssigneesInGroup(parsed.assigneeIds, group);
  await requireActiveBrand(parsed.brandId);

  const files = formData.getAll("images").filter((f) => f instanceof File) as File[];
  const images = await saveUploadedImages(files, "social-posts");
  const businessId = await requireCurrentBusinessId();

  // Several platforms picked at once become sibling posts sharing the same
  // content, each tracking its own approval/auto-publish status independently.
  await Promise.all(
    parsed.platforms.map((platform) =>
      db.socialPost.create({
        data: {
          groupId,
          brandId: parsed.brandId,
          title: parsed.title,
          platform,
          contentType: parsed.contentType,
          caption: parsed.caption,
          notes: parsed.notes,
          scheduledAt: parsed.scheduledAt,
          status: parsed.scheduledAt ? "SCHEDULED" : "IDEA",
          assignees: { connect: parsed.assigneeIds.map((id) => ({ id })) },
          autoPublish: parsed.autoPublish ?? false,
          images,
          createdById: session.staffId,
          businessId,
        },
      }),
    ),
  );

  const notifyIds = parsed.assigneeIds.filter((id) => id !== session.staffId);
  await Promise.all(
    notifyIds.map((staffId) =>
      notifyStaff(
        staffId,
        "TASK_ASSIGNED",
        "New content post assigned",
        `${session.name} assigned you: ${parsed.title}`,
        "/creative",
      ),
    ),
  );

  revalidatePath("/creative");
}

async function requirePostAccess(postId: string, session: SessionPayload) {
  const post = await db.socialPost.findUniqueOrThrow({ where: { id: postId }, include: { group: { include: { members: true } } } });
  if (!canActOnGroup(post.group, session)) throw new Error("Forbidden");
  return post;
}

export async function updateSocialPost(postId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  const post = await requirePostAccess(postId, session);
  const parsed = postSchema.parse({
    title: formData.get("title"),
    brandId: formData.get("brandId"),
    platform: formData.get("platform"),
    contentType: emptyToUndefined(formData.get("contentType")),
    caption: emptyToUndefined(formData.get("caption")),
    notes: emptyToUndefined(formData.get("notes")),
    scheduledAt: emptyToUndefined(formData.get("scheduledAt")),
    assigneeIds: formData.getAll("assigneeIds"),
    autoPublish: formData.get("autoPublish") === "on",
  });
  assertAssigneesInGroup(parsed.assigneeIds, post.group);
  await requireActiveBrand(parsed.brandId);

  const files = formData.getAll("images").filter((f) => f instanceof File) as File[];
  const newImages = await saveUploadedImages(files, "social-posts");

  // Any edit to an already-approved post needs a fresh look before it can
  // auto-publish again — approval isn't a one-time rubber stamp.
  const wasApproved =
    Boolean(post.approvedById) &&
    !post.publishedToInstagramAt &&
    !post.publishedToFacebookAt &&
    !post.publishedToPinterestAt &&
    !post.publishedToTelegramAt &&
    !post.publishedToBlueskyAt;

  await db.socialPost.update({
    where: { id: postId },
    data: {
      title: parsed.title,
      brandId: parsed.brandId,
      platform: parsed.platform,
      contentType: parsed.contentType,
      caption: parsed.caption,
      notes: parsed.notes,
      scheduledAt: parsed.scheduledAt,
      assignees: { set: parsed.assigneeIds.map((id) => ({ id })) },
      autoPublish: parsed.autoPublish ?? false,
      images: newImages.length > 0 ? [...post.images, ...newImages] : undefined,
      ...(wasApproved ? { approvedById: null, approvedAt: null } : {}),
    },
  });

  revalidatePath("/creative");
  revalidatePath(`/creative/posts/${postId}`);
}

/** Owner/Admin only — required before an auto-publish post is eligible to actually post to Instagram. */
export async function approveSocialPost(postId: string) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canManageStaff(session.roles)) throw new Error("Forbidden");

  const post = await requirePostAccess(postId, session);
  if (!post.autoPublish) throw new Error("Turn on auto-publish for this post before approving it.");
  if (!post.scheduledAt) throw new Error("This post needs a scheduled date before it can be approved.");
  if (!AUTO_PUBLISHABLE_PLATFORMS.includes(post.platform as (typeof AUTO_PUBLISHABLE_PLATFORMS)[number])) {
    throw new Error(
      `Auto-publish only supports ${AUTO_PUBLISHABLE_PLATFORMS.map((p) => AUTO_PUBLISHABLE_PLATFORM_LABELS[p]).join(", ")} right now.`,
    );
  }
  if (!(await autoPublishConfigured(post.brandId, post.platform))) {
    const label = AUTO_PUBLISHABLE_PLATFORM_LABELS[post.platform as (typeof AUTO_PUBLISHABLE_PLATFORMS)[number]];
    throw new Error(`${label} isn't connected for this brand yet — connect it under Creative Hub › Channels first.`);
  }

  await db.socialPost.update({
    where: { id: postId },
    data: { approvedById: session.staffId, approvedAt: new Date() },
  });

  revalidatePath("/creative");
  revalidatePath(`/creative/posts/${postId}`);
}

export async function updateSocialPostStatus(postId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  await requirePostAccess(postId, session);
  const status = statusSchema.parse(formData.get("status"));

  await db.socialPost.update({
    where: { id: postId },
    data: { status, postedAt: status === "POSTED" ? new Date() : null },
  });

  revalidatePath("/creative");
  revalidatePath(`/creative/posts/${postId}`);
}

export async function deleteSocialPost(postId: string) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  await requirePostAccess(postId, session);
  await db.socialPost.delete({ where: { id: postId } });
  revalidatePath("/creative");
  redirect("/creative");
}

/**
 * Called from the "AI Assist" section of the post composer (SocialPostModal)
 * via useTransition, not a form submit — see ExpenseForm's scanReceipt for
 * the same not-a-form-submit AI pattern. Same graceful-degrade shape: a
 * clear message instead of a caption when no provider is configured, never a
 * thrown error the composer would have to catch.
 */
export async function draftCaption(
  brandId: string,
  platform: string,
  framework: string,
  topic: string,
): Promise<{ draft: CaptionDraft | null; error?: string }> {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  if (!topic.trim()) return { draft: null, error: "Give it a topic to write about first." };

  if (!aiConfigured()) {
    return { draft: null, error: "AI drafting isn't set up yet — ask an Owner to add ANTHROPIC_API_KEY. You can still write the caption yourself below." };
  }

  const parsedFramework = (CAPTION_FRAMEWORKS as readonly string[]).includes(framework) ? (framework as CaptionFramework) : "STRAIGHT";
  const brand = await db.brand.findUnique({
    where: { id: brandId },
    select: { voiceTone: true, voiceAudience: true, voiceGuidelines: true, voiceExamples: true, voiceLexicon: true, voiceBannedWords: true },
  });
  const voice: BrandVoice = {
    tone: brand?.voiceTone ?? null,
    audience: brand?.voiceAudience ?? null,
    guidelines: brand?.voiceGuidelines ?? null,
    examples: brand?.voiceExamples ?? null,
    lexicon: brand?.voiceLexicon ?? null,
    bannedWords: brand?.voiceBannedWords ?? null,
  };

  const draft = await draftSocialCaption({ topic: topic.trim(), framework: parsedFramework, platform, voice });
  if (draft === null) return { draft: null, error: "Couldn't draft one just now — try again, or write it yourself below." };
  return { draft };
}

/**
 * Called from the Content Ideas page's "Generate ideas" button. Ideas are
 * intentionally not persisted — this is a planning aid, regenerated on
 * request, not a record anything else reads; a Creative turns a good one
 * into an actual post by hand via "Plan a post".
 */
export async function generateIdeas(brandId: string): Promise<{ ideas: ContentIdea[] | null; error?: string }> {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  if (!aiConfigured()) {
    return { ideas: null, error: "AI drafting isn't set up yet — ask an Owner to add ANTHROPIC_API_KEY." };
  }

  const brand = await db.brand.findUnique({
    where: { id: brandId },
    select: { contentPillars: true, voiceTone: true, voiceAudience: true, voiceGuidelines: true, voiceExamples: true, voiceLexicon: true, voiceBannedWords: true },
  });
  const pillars = (brand?.contentPillars ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (pillars.length < 3) {
    return { ideas: null, error: "Set at least 3 content pillars for this brand first, in Brand Voice." };
  }

  const voice: BrandVoice = {
    tone: brand?.voiceTone ?? null,
    audience: brand?.voiceAudience ?? null,
    guidelines: brand?.voiceGuidelines ?? null,
    examples: brand?.voiceExamples ?? null,
    lexicon: brand?.voiceLexicon ?? null,
    bannedWords: brand?.voiceBannedWords ?? null,
  };

  const ideas = await generateContentIdeas({ pillars, voice });
  if (ideas === null) return { ideas: null, error: "Couldn't generate ideas just now — try again." };
  return { ideas };
}
