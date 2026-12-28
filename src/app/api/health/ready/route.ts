import {NextResponse} from "next/server";
import {db} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Minimal readiness probe for load balancers and deployment smoke tests.
 * It reports only whether the application can reach its configured database;
 * it never exposes connection strings, schema names, exception messages or
 * provider credentials.
 */
export async function GET() {
  const checkedAt = new Date().toISOString();
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ready", checks: { database: "ok" }, checkedAt },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { status: "not_ready", checks: { database: "unavailable" }, checkedAt },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
