import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";

/**
 * Polled client-side by AppShell so the inbox/notification badges update
 * while a staff member stays on one page, instead of only refreshing on
 * the next full navigation (the layout that computes the initial count
 * is a server component and never re-runs on its own).
 */
export async function GET() {
  let session;
  try {
    session = await requireSession({ shopkeeper: true });
  } catch {
    return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  }

  const [notifications, messages] = await Promise.all([
    db.notification.count({ where: { staffId: session.staffId, readAt: null } }),
    db.message.count({ where: { recipientId: session.staffId, readAt: null } }),
  ]);

  return NextResponse.json({ notifications, messages });
}
