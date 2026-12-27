import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!isPlatformSuperadmin(session.email)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await context.params;
  const event = await db.sellAnythingEventInbox.findUnique({ where: { id } });
  if (!event) return NextResponse.json({ error: "Event receipt not found." }, { status: 404 });
  if (event.status !== "REJECTED") return NextResponse.json({ error: "Only rejected receipts can be retried." }, { status: 409 });
  if (event.attemptCount >= 5) return NextResponse.json({ error: "Retry limit reached. Correct the mapping and use the controlled support process." }, { status: 409 });
  const updated = await db.sellAnythingEventInbox.update({
    where: { id },
    data: { status: "RECEIVED", lastErrorCode: null, nextAttemptAt: new Date(), reconciliationStatus: "PENDING" },
    select: { id: true, status: true, attemptCount: true, nextAttemptAt: true },
  });
  return NextResponse.json({ ok: true, event: updated, note: "Receipt returned to RECEIVED. Run the dry-run validator again; no journal is posted." });
}
