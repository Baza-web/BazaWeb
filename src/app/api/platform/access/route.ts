import { NextRequest, NextResponse } from "next/server";
import { answerAccess } from "@/lib/clientAccess";

export const dynamic = "force-dynamic";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * One of the group's other systems asks whether an account may use it.
 *   Authorization: Bearer <the system's own connection key>
 *   { "account": "gem-research-lab-ceylon", "name": "Gem Research Lab" }  →  { "allowed": true }
 * The key says which system is asking, so one system can't ask about another.
 */
export async function POST(request: NextRequest) {
  const key = /^Bearer (\S{20,200})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return reply({ error: "unauthorized" }, 401);
  const body = (await request.json().catch(() => null)) as { account?: unknown; name?: unknown } | null;
  const answer = await answerAccess(key, body?.account, body?.name);
  if (!answer) return reply({ error: "unauthorized" }, 401);
  return reply(answer, "error" in answer ? 400 : 200);
}
