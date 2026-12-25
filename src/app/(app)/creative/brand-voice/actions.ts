"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { requirePlanFeature } from "@/lib/planLimits";

const voiceSchema = z.object({
  voiceTone: z.string().trim().max(500).optional(),
  voiceAudience: z.string().trim().max(500).optional(),
  voiceGuidelines: z.string().trim().max(2000).optional(),
  voiceExamples: z.string().trim().max(4000).optional(),
  contentPillars: z.string().trim().max(500).optional(),
  voiceLexicon: z.string().trim().max(1000).optional(),
  voiceBannedWords: z.string().trim().max(1000).optional(),
});

function emptyToNull(value: string | undefined): string | null {
  return value && value.length > 0 ? value : null;
}

/**
 * Not a structural brand change (gold certs, active status) — this is
 * Creative Hub content any Creative team member tunes directly, same bar as
 * writing a caption. No edit-request gate, unlike updateBrand/toggle*
 * in app/(app)/brands/actions.ts.
 */
export async function updateBrandVoice(brandId: string, formData: FormData) {
  const session = await requireSessionOrRedirect();
  await requirePlanFeature("creative");
  if (!canAccessCreativeHub(session.roles)) throw new Error("Forbidden");

  const parsed = voiceSchema.safeParse({
    voiceTone: String(formData.get("voiceTone") ?? ""),
    voiceAudience: String(formData.get("voiceAudience") ?? ""),
    voiceGuidelines: String(formData.get("voiceGuidelines") ?? ""),
    voiceExamples: String(formData.get("voiceExamples") ?? ""),
    contentPillars: String(formData.get("contentPillars") ?? ""),
    voiceLexicon: String(formData.get("voiceLexicon") ?? ""),
    voiceBannedWords: String(formData.get("voiceBannedWords") ?? ""),
  });
  if (!parsed.success) {
    redirect("/creative/brand-voice?brand=" + encodeURIComponent(brandId) + "&error=" + encodeURIComponent("One of those fields is too long."));
  }

  await db.brand.update({
    where: { id: brandId },
    data: {
      voiceTone: emptyToNull(parsed.data.voiceTone),
      voiceAudience: emptyToNull(parsed.data.voiceAudience),
      voiceGuidelines: emptyToNull(parsed.data.voiceGuidelines),
      voiceExamples: emptyToNull(parsed.data.voiceExamples),
      contentPillars: emptyToNull(parsed.data.contentPillars),
      voiceLexicon: emptyToNull(parsed.data.voiceLexicon),
      voiceBannedWords: emptyToNull(parsed.data.voiceBannedWords),
    },
  });

  revalidatePath("/creative/brand-voice");
  redirect("/creative/brand-voice?brand=" + encodeURIComponent(brandId) + "&message=" + encodeURIComponent("Voice profile saved."));
}
