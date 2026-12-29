"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageAccounting } from "@/lib/rbac";
import { backfillMissingJournalEntries } from "@/lib/accountingHealth";
import { requireCurrentBusinessId } from "@/lib/tenantContext";

const lockSchema = z.object({ lockedThrough: z.coerce.date() });

/** Blocks any new Sale/Expense/manual Journal Entry dated on or before this date — see assertPeriodNotLocked in src/lib/ledger.ts. */
export async function setAccountingLockThrough(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const parsed = lockSchema.parse({ lockedThrough: formData.get("lockedThrough") });
  const businessId = await requireCurrentBusinessId();
  await db.business.update({
    where: { id: businessId },
    data: { accountingLockedThrough: parsed.lockedThrough, accountingLockedByEmail: session.email, accountingLockedAt: new Date() },
  });
  revalidatePath("/accounting/setup");
}

export async function clearAccountingLock() {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const businessId = await requireCurrentBusinessId();
  await db.business.update({
    where: { id: businessId },
    data: { accountingLockedThrough: null, accountingLockedByEmail: null, accountingLockedAt: null },
  });
  revalidatePath("/accounting/setup");
}

export async function runBackfill(): Promise<{ salesPosted: number; expensesPosted: number }> {
  const session = await requireSessionOrRedirect();
  if (!canManageAccounting(session.roles)) throw new Error("Forbidden");

  const result = await backfillMissingJournalEntries(session);
  revalidatePath("/accounting/setup");
  revalidatePath("/accounting/health-check");
  revalidatePath("/accounting/trial-balance");
  revalidatePath("/accounting/balance-sheet");
  return result;
}
