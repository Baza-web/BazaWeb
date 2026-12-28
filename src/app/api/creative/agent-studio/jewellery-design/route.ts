import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { runSilverBoutiqueJewelleryAgent } from "@/lib/agents/run-silver-boutique-jewellery";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    if (!canAccessCreativeHub(session.roles)) {
      return NextResponse.json({ error: "You do not have permission to use the Agent Studio." }, { status: 403 });
    }
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 20_000) {
      return NextResponse.json({ error: "The design brief is too large. Please shorten it and retry." }, { status: 413 });
    }
    const body: unknown = await request.json();
    const execution = await runSilverBoutiqueJewelleryAgent(body);
    return NextResponse.json({ agent: "Silver Boutique Personalized Jewellery Design Agent", provider: execution.provider, result: execution.result });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Please sign in again to use Agent Studio." }, { status: 401 });
    if (error instanceof Error && error.name === "ZodError") return NextResponse.json({ error: "Please check the design brief fields and try again." }, { status: 400 });
    if (error instanceof Error && error.name === "JewelleryAgentConfigurationError") return NextResponse.json({ error: error.message }, { status: 503 });
    console.error("Jewellery design agent failed:", error);
    return NextResponse.json({ error: "The design agent could not complete this request. Please retry." }, { status: 502 });
  }
}
