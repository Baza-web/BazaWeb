"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";

export async function markAllNotificationsRead() {
  const session = await requireSessionOrRedirect({ shopkeeper: true });
  await db.notification.updateMany({
    where: { staffId: session.staffId, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/notifications");
}
