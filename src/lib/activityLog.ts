import "server-only";
import { db } from "./db";
import type { SessionPayload } from "./auth";
import type { Prisma } from "@prisma/client";

/**
 * Records a routine staff action to the Owner/Admin activity feed — actions that
 * take effect immediately and never go through EditRequest/DeletionRequest's
 * maker-checker queue (order status changes, task updates, attendance, leave).
 * Called explicitly after each action's own mutation succeeds, never inferred
 * automatically, since AsyncLocalStorage-based implicit request context doesn't
 * survive an await in this app's Server Components (see tenantContext.ts).
 * Never throws: a missed log entry is far cheaper than failing the action it's
 * attached to.
 */
export async function logActivity(
  session: SessionPayload,
  entry: {
    action: string;
    entityType: string;
    entityId?: string;
    entityLabel: string;
    summary: string;
    metadata?: Prisma.JsonObject;
  },
) {
  try {
    await db.staffActivityLog.create({
      data: {
        businessId: session.businessId,
        staffId: session.staffId,
        branchId: session.branchId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        entityLabel: entry.entityLabel,
        summary: entry.summary,
        metadata: entry.metadata,
      },
    });
  } catch (err) {
    console.error("logActivity failed:", err);
  }
}
