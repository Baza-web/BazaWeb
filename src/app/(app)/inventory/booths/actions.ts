"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canManageInventory, isCompanyWide } from "@/lib/rbac";
import { isCurrencyCode } from "@/lib/currency";
import { logActivity } from "@/lib/activityLog";
import { requireCurrentBusinessId } from "@/lib/tenantContext";
import { CustodyError, parseDay, text, toActionError, type ActionResult } from "@/lib/custodyJobs";
import { bringBackFromBooth, openBoothFor, takeToBooth } from "@/lib/booths";

const NOT_ALLOWED = { error: "You don't have permission to manage booths." };
const NOT_OPEN = "This booth is closed, or isn't in your branch.";

function refresh(boothId: string) {
  revalidatePath("/inventory/booths");
  revalidatePath(`/inventory/booths/${boothId}`);
  revalidatePath("/inventory");
  revalidatePath("/inventory/where");
  revalidatePath("/dashboard");
}

function boothFields(formData: FormData) {
  const name = text(formData.get("name"), 80);
  if (!name) throw new CustodyError("Give the booth a name, for example the name of the show.");
  const currency = formData.get("currency");
  if (!isCurrencyCode(currency)) throw new CustodyError("Choose the currency customers pay in there.");
  const startsOn = parseDay(formData.get("startsOn"), "first day");
  const endsOn = parseDay(formData.get("endsOn"), "last day");
  if (startsOn && endsOn && endsOn.getTime() < startsOn.getTime() - 86_400_000 / 2) throw new CustodyError("The last day can't be before the first day.");
  return { name, currency, startsOn, endsOn, place: text(formData.get("place"), 120), notes: text(formData.get("notes")) };
}

/** Opens a booth; the stones are added on the next screen. */
export async function createBooth(formData: FormData): Promise<{ ok: true; id: string } | { error: string }> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NOT_ALLOWED;
  try {
    const fields = boothFields(formData);
    const branchId = isCompanyWide(session.roles) ? text(formData.get("branchId")) : session.branchId;
    const branch = branchId ? await db.branch.findFirst({ where: { id: branchId }, select: { id: true } }) : null;
    if (!branch) throw new CustodyError("Choose the branch the stones come from.");
    const booth = await db.booth.create({ data: { ...fields, branchId: branch.id, createdById: session.staffId, businessId: await requireCurrentBusinessId() } });
    await logActivity(session, { action: "CREATE", entityType: "BOOTH", entityId: booth.id, entityLabel: booth.name, summary: `Opened the booth ${booth.name}` });
    refresh(booth.id);
    return { ok: true, id: booth.id };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateBooth(boothId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NOT_ALLOWED;
  try {
    const saved = await db.booth.updateMany({ where: { id: boothId, closedAt: null, ...branchScope(session) }, data: boothFields(formData) });
    if (saved.count !== 1) throw new CustodyError(NOT_OPEN);
    refresh(boothId);
    return { ok: true, message: "Saved." };
  } catch (err) {
    return toActionError(err);
  }
}

const stones = (n: number) => `${n} stone${n === 1 ? "" : "s"}`;

export async function takeStones(boothId: string, itemIds: string[]): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NOT_ALLOWED;
  try {
    const booth = await openBoothFor(session, String(boothId));
    if (!booth) throw new CustodyError(NOT_OPEN);
    const count = await takeToBooth(session, booth, itemIds.map(String));
    await logActivity(session, { action: "UPDATE", entityType: "BOOTH", entityId: booth.id, entityLabel: booth.name, summary: `Took ${stones(count)} to the booth ${booth.name}` });
    refresh(booth.id);
    return { ok: true, message: `${stones(count)} now at ${booth.name}.` };
  } catch (err) {
    return toActionError(err);
  }
}

export async function bringBackStones(boothId: string, itemIds: string[]): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NOT_ALLOWED;
  try {
    const booth = await openBoothFor(session, String(boothId));
    if (!booth) throw new CustodyError(NOT_OPEN);
    const count = await bringBackFromBooth(session, booth, itemIds.map(String));
    await logActivity(session, { action: "UPDATE", entityType: "BOOTH", entityId: booth.id, entityLabel: booth.name, summary: `Brought ${stones(count)} back from the booth ${booth.name}` });
    refresh(booth.id);
    return { ok: true, message: `${stones(count)} back in the shop.` };
  } catch (err) {
    return toActionError(err);
  }
}

/** Only once every stone is accounted for: sold, or counted back in. */
export async function closeBooth(boothId: string, formData: FormData): Promise<ActionResult> {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NOT_ALLOWED;
  try {
    const booth = await openBoothFor(session, boothId);
    if (!booth) throw new CustodyError(NOT_OPEN);
    const note = text(formData.get("note"), 300);
    await db.$transaction(async (tx) => {
      // Taking stones locks the same row, so none can arrive between the count and the closing.
      await tx.$queryRaw`SELECT "id" FROM "Booth" WHERE "id" = ${booth.id} FOR UPDATE`;
      const left = await tx.boothStone.count({ where: { boothId: booth.id, status: "OUT" } });
      if (left > 0) throw new CustodyError(`${stones(left)} still at this booth. Bring ${left === 1 ? "it" : "them"} back first.`);
      await tx.booth.update({ where: { id: booth.id }, data: { closedAt: new Date(), ...(note ? { notes: [booth.notes, note].filter(Boolean).join("\n") } : {}) } });
    });
    await logActivity(session, { action: "UPDATE", entityType: "BOOTH", entityId: booth.id, entityLabel: booth.name, summary: `Closed the booth ${booth.name}` });
    refresh(booth.id);
    return { ok: true, message: "Booth closed." };
  } catch (err) {
    return toActionError(err);
  }
}
