"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect, type SessionPayload } from "@/lib/auth";
import { canAccessCreativeHub, canManageStaff } from "@/lib/rbac";
import { saveUploadedImages } from "@/lib/uploads";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { requirePlanFeature } from "@/lib/planLimits";
import { wordpressConfigured } from "@/lib/wordpress";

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

const postSchema = z.object({
  title: z.string().min(2),
  brandId: z.string().min(1),
  bodyHtml: z.string().min(1, "Write something for the post body."),
  excerpt: z.string().optional(),
  scheduledAt: z.coerce.date().optional(),
});

export async function createBlogPost(formData: FormData) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  const parsed = postSchema.parse({
    title: formData.get("title"),
    brandId: formData.get("brandId"),
    bodyHtml: formData.get("bodyHtml"),
    excerpt: emptyToUndefined(formData.get("excerpt")),
    scheduledAt: emptyToUndefined(formData.get("scheduledAt")),
  });
  await requireActiveBrand(parsed.brandId);

  const files = formData.getAll("featuredImage").filter((f) => f instanceof File) as File[];
  const images = await saveUploadedImages(files, "blog-posts");
  const businessId = await requireCurrentBusinessId();

  const post = await db.blogPost.create({
    data: {
      brandId: parsed.brandId,
      title: parsed.title,
      bodyHtml: parsed.bodyHtml,
      excerpt: parsed.excerpt,
      featuredImage: images[0],
      scheduledAt: parsed.scheduledAt,
      status: parsed.scheduledAt ? "SCHEDULED" : "DRAFT",
      createdById: session.staffId,
      businessId,
    },
  });

  revalidatePath("/creative/blog");
  redirect(`/creative/blog/${post.id}`);
}

async function requirePostAccess(postId: string, session: SessionPayload) {
  await requirePlanFeature("creative");
  const post = await db.blogPost.findUniqueOrThrow({ where: { id: postId } });
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");
  return post;
}

export async function updateBlogPost(postId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  const post = await requirePostAccess(postId, session);

  const parsed = postSchema.parse({
    title: formData.get("title"),
    brandId: formData.get("brandId"),
    bodyHtml: formData.get("bodyHtml"),
    excerpt: emptyToUndefined(formData.get("excerpt")),
    scheduledAt: emptyToUndefined(formData.get("scheduledAt")),
  });
  await requireActiveBrand(parsed.brandId);

  const files = formData.getAll("featuredImage").filter((f) => f instanceof File) as File[];
  const newImages = await saveUploadedImages(files, "blog-posts");

  // Any edit to an already-approved, not-yet-published post needs a fresh
  // look before it can auto-publish again — same reasoning as SocialPost.
  const wasApproved = Boolean(post.approvedById) && !post.publishedAt;

  await db.blogPost.update({
    where: { id: postId },
    data: {
      brandId: parsed.brandId,
      title: parsed.title,
      bodyHtml: parsed.bodyHtml,
      excerpt: parsed.excerpt,
      featuredImage: newImages[0] ?? undefined,
      scheduledAt: parsed.scheduledAt,
      status: post.status === "PUBLISHED" ? "PUBLISHED" : parsed.scheduledAt ? "SCHEDULED" : "DRAFT",
      ...(wasApproved ? { approvedById: null, approvedAt: null } : {}),
    },
  });

  revalidatePath("/creative/blog");
  revalidatePath(`/creative/blog/${postId}`);
}

/** Owner/Admin only — required before a scheduled post is eligible to actually publish to WordPress. */
export async function approveBlogPost(postId: string) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canManageStaff(session.roles)) throw new Error("Forbidden");

  const post = await db.blogPost.findUniqueOrThrow({ where: { id: postId } });
  if (post.status !== "SCHEDULED") throw new Error("Set a scheduled date before approving this post.");
  if (!(await wordpressConfigured(post.brandId))) {
    throw new Error("WordPress isn't connected for this brand yet — connect it under Creative Hub › Channels first.");
  }

  await db.blogPost.update({
    where: { id: postId },
    data: { approvedById: session.staffId, approvedAt: new Date() },
  });

  revalidatePath("/creative/blog");
  revalidatePath(`/creative/blog/${postId}`);
}

export async function deleteBlogPost(postId: string) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  await db.blogPost.delete({ where: { id: postId } });
  revalidatePath("/creative/blog");
  redirect("/creative/blog");
}
