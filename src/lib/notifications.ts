import "server-only";
import { db } from "./db";
import { sendWebPush } from "./push";
import type { NotificationType } from "@prisma/client";

export async function notifyStaff(
  staffId: string,
  type: NotificationType,
  title: string,
  body: string,
  link?: string,
) {
  // Looked up from the staff row itself (not ambient tenant context) because this is
  // also called from unauthenticated cron routes that never establish a request-scoped
  // business — the staff row always knows its own tenant regardless of caller.
  const { businessId } = await db.staff.findUniqueOrThrow({ where: { id: staffId }, select: { businessId: true } });
  await db.notification.create({
    data: { staffId, type, title, body, link, businessId },
  });

  const subscriptions = await db.pushSubscription.findMany({ where: { staffId } });
  await Promise.all(
    subscriptions.map((sub) =>
      sendWebPush(sub, { title, body, link }),
    ),
  );
}
