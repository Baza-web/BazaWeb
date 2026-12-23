"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageLabelTemplates } from "@/lib/rbac";
import { hasItemLabelFeature } from "@/lib/itemQr";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { labelSpecSchema, labelTemplateNameSchema, type LabelSpec } from "@/lib/labelLayout";

type Result = { error: string } | { ok: true; id: string };

/**
 * Every action here changes a business-wide setting, so each one re-checks
 * the same two things itself — the role (Owner/Admin/Manager) and the plan —
 * rather than trusting that the page which rendered the button did: a
 * server action is its own public endpoint. Printing needs no action at all
 * (it is the browser's print dialog), which is why there isn't one.
 */
async function requireTemplateManager() {
  const session = await requireSessionOrRedirect();
  if (!canManageLabelTemplates(session.roles)) throw new Error("Forbidden");
  if (!(await hasItemLabelFeature())) throw new Error("Forbidden");
  return session;
}

function firstIssue(error: { issues: { message: string; path: PropertyKey[] }[] }) {
  const issue = error.issues[0];
  const field = issue?.path.length ? `${String(issue.path[0])}: ` : "";
  return issue ? `${field}${issue.message}` : "Those label settings aren't valid.";
}

/**
 * Creates a template (templateId null) or overwrites one. The id is only
 * ever used inside a tenant-scoped query, so another business's template
 * id matches nothing here and is reported as gone, not updated.
 */
export async function saveLabelTemplate(templateId: string | null, name: string, spec: LabelSpec): Promise<Result> {
  await requireTemplateManager();

  const parsedName = labelTemplateNameSchema.safeParse(name);
  if (!parsedName.success) return { error: firstIssue(parsedName.error) };
  const parsed = labelSpecSchema.safeParse(spec);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const data = {
    ...parsed.data,
    name: parsedName.data,
    // Panel sizes mean nothing on a single-panel label; don't keep stale ones around.
    panelWidthMm: parsed.data.twoPanel ? parsed.data.panelWidthMm : null,
    panelGapMm: parsed.data.twoPanel ? parsed.data.panelGapMm : null,
  };

  try {
    if (templateId) {
      const updated = await db.labelTemplate.updateMany({ where: { id: templateId }, data });
      if (updated.count === 0) return { error: "That template no longer exists — save it as a new one instead." };
      revalidatePath("/inventory/labels", "layout");
      return { ok: true, id: templateId };
    }
    const last = await db.labelTemplate.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const created = await db.labelTemplate.create({
      data: { ...data, sortOrder: (last?.sortOrder ?? -1) + 1, businessId: await requireCurrentBusinessId() },
    });
    revalidatePath("/inventory/labels", "layout");
    return { ok: true, id: created.id };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: `There is already a template called "${parsedName.data}" — choose another name.` };
    }
    throw e;
  }
}

export async function deleteLabelTemplate(templateId: string): Promise<{ error: string } | { ok: true }> {
  await requireTemplateManager();
  // Deleting a template never affects anything already printed — a sticker
  // carries its item's code, not a reference to the layout it was printed with.
  const deleted = await db.labelTemplate.deleteMany({ where: { id: templateId } });
  if (deleted.count === 0) return { error: "That template was already removed." };
  revalidatePath("/inventory/labels", "layout");
  return { ok: true };
}

/** "Show price on QR page" — what any member of the public sees after scanning one of this business's stickers. */
export async function updateQrShowPrice(formData: FormData) {
  await requireTemplateManager();
  const businessId = await requireCurrentBusinessId();
  await db.business.update({ where: { id: businessId }, data: { qrShowPrice: formData.get("qrShowPrice") === "on" } });
  revalidatePath("/inventory/labels", "layout");
}
