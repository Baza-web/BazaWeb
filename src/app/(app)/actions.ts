"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { clearSessionCookie, createSessionCookie, homePath, requireSessionOrRedirect } from "@/lib/auth";
import { canEditNavOrder } from "@/lib/rbac";
import { db } from "@/lib/db";
import { requireCurrentBusinessId } from "@/lib/tenantContext";

export async function logout() {
  await clearSessionCookie();
  redirect("/login");
}

/**
 * Jumps to another business this same login already proved the password
 * for, without asking for it again. Deliberately only ever reads from the
 * CURRENT session's own `linkedAccounts` — set once, at login, from
 * verified candidates — never from the database, since a Staff lookup made
 * while this session's businessId cookie is still the old one would be
 * auto-scoped to that old business by the Prisma extension and could never
 * find the target business's row anyway. That's by design: there is no
 * code path anywhere in this app that queries across businesses.
 */
export async function switchBusiness(targetStaffId: string) {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  const target = session.linkedAccounts?.find((a) => a.staffId === targetStaffId);
  if (!target) throw new Error("That business isn't one you're currently signed into.");

  await createSessionCookie({ ...target, linkedAccounts: session.linkedAccounts, phoneCode: session.phoneCode });
  redirect(await homePath(target));
}

/**
 * Revokes this device's push subscription before logout, so a shared
 * device doesn't keep delivering the previous staff member's private
 * notification previews to whoever uses it next.
 */
export async function unsubscribeDevicePush(endpoint: string) {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  await db.pushSubscription.deleteMany({
    where: { endpoint, staffId: session.staffId },
  });
}

/**
 * Saves the sidebar's drag-and-drop order as a list of hrefs — company-wide,
 * not per-user, since only Owner/Admin may change it (matches the nav
 * edit-mode gate in AppShell, but this is the authoritative check: the
 * client-side gate is just UX, not security).
 */
export async function updateNavOrder(order: string[]) {
  const session = await requireSessionOrRedirect();
  if (!canEditNavOrder(session.roles)) throw new Error("Forbidden");

  if (!Array.isArray(order) || order.some((href) => typeof href !== "string")) {
    throw new Error("Invalid order.");
  }

  const businessId = await requireCurrentBusinessId();
  await db.navSettings.upsert({
    where: { id: businessId },
    create: { id: businessId, businessId, order },
    update: { order },
  });

  revalidatePath("/", "layout");
}
