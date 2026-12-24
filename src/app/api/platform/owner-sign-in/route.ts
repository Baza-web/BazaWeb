import { NextRequest, NextResponse } from "next/server";
import { takePass } from "@/lib/oneLogin";

export const dynamic = "force-dynamic";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * A system hands in the pass the owner's browser brought it (docs/one-login.md, step 4).
 *   Authorization: Bearer <the system's own connection key>
 *   { "code": "…", "verifier": "…" }  →  { "ok": true, "email": "…", "name": "…" }  or  { "ok": false }
 */
export async function POST(request: NextRequest) {
  const key = /^Bearer (\S{20,200})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return reply({ error: "unauthorized" }, 401);
  const body = (await request.json().catch(() => null)) as { code?: unknown; verifier?: unknown } | null;
  const answer = await takePass(key, body?.code, body?.verifier);
  return answer ? reply(answer) : reply({ error: "unauthorized" }, 401);
}
