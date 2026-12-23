"use server";

import { revalidatePath } from "next/cache";
import type { ServicePartyKind } from "@prisma/client";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { CustodyError, text, toActionError, type ActionResult } from "@/lib/custodyJobs";

const KINDS: ServicePartyKind[] = ["CUTTER", "LAB"];
const KIND_WORD: Record<ServicePartyKind, string> = { CUTTER: "cutter", LAB: "lab" };

/** Add or edit a cutter / lab. They are never deleted — untick "Active" to retire one, so old jobs keep their name. */
export async function saveServiceParty(formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return { error: "You don't have permission to manage cutters and labs." };
  try {
    const id = text(formData.get("id"));
    const kind = String(formData.get("kind")) as ServicePartyKind;
    if (!KINDS.includes(kind)) throw new CustodyError("Choose cutter or lab.");
    const name = text(formData.get("name"), 120);
    if (!name || name.length < 2) throw new CustodyError("Enter a name (at least 2 letters).");
    const phone = text(formData.get("phone"), 40);
    const notes = text(formData.get("notes"), 500);
    const active = id ? formData.get("active") === "on" : true;

    const clash = await db.serviceParty.findFirst({
      where: { kind, name: { equals: name, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) },
      select: { id: true },
    });
    if (clash) throw new CustodyError(`There is already a ${KIND_WORD[kind]} called "${name}".`);

    if (id) {
      const existing = await db.serviceParty.findFirst({ where: { id } });
      if (!existing) throw new CustodyError("That entry no longer exists.");
      await db.serviceParty.update({ where: { id }, data: { name, phone, notes, active } });
      await logActivity(session, {
        action: "UPDATE",
        entityType: "SERVICE_PARTY",
        entityId: id,
        entityLabel: name,
        summary: `Updated ${KIND_WORD[existing.kind]} ${name}${active ? "" : " (inactive)"}`,
      });
    } else {
      const created = await db.serviceParty.create({ data: { kind, name, phone, notes, businessId: await requireCurrentBusinessId() } });
      await logActivity(session, {
        action: "CREATE",
        entityType: "SERVICE_PARTY",
        entityId: created.id,
        entityLabel: name,
        summary: `Added ${KIND_WORD[kind]} ${name}`,
      });
    }
    revalidatePath("/inventory/directory");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
