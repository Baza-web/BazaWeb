import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { runSilverBoutiqueJewelleryAgent } from "@/lib/agents/run-silver-boutique-jewellery";
import { db } from "@/lib/db";
import { SILVER_BOUTIQUE_AGENT } from "@/lib/agents/silver-boutique-jewellery";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    if (!canAccessCreativeHub(session.roles)) return NextResponse.json({ error: "You do not have permission to use the Agent Studio." }, { status: 403 });
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 20_000) return NextResponse.json({ error: "The design brief is too large. Please shorten it and retry." }, { status: 413 });
    const body: unknown = await request.json();

    const brand = await db.brand.findFirst({ where: { businessId: session.businessId, name: "Silver Boutique" }, select: { id: true } });
    const agent = await db.agentDefinition.upsert({
      where: { businessId_slug: { businessId: session.businessId, slug: SILVER_BOUTIQUE_AGENT.slug } },
      create: { businessId: session.businessId, brandId: brand?.id ?? null, name: SILVER_BOUTIQUE_AGENT.name, slug: SILVER_BOUTIQUE_AGENT.slug, description: SILVER_BOUTIQUE_AGENT.description, createdById: session.staffId },
      update: { brandId: brand?.id ?? undefined, status: "ACTIVE" },
    });
    let version = await db.agentVersion.findFirst({ where: { businessId: session.businessId, agentId: agent.id }, orderBy: { version: "desc" } });
    if (!version) version = await db.agentVersion.create({ data: { businessId: session.businessId, agentId: agent.id, version: 1, systemPrompt: SILVER_BOUTIQUE_AGENT.systemPrompt, userPrompt: "Personalized jewellery design brief and structured concept generation.", changeNote: "Imported canonical Silver Boutique design agent instructions", createdById: session.staffId } });
    const memories = await db.agentMemory.findMany({ where: { businessId: session.businessId, agentId: agent.id }, orderBy: { updatedAt: "desc" }, take: 30, select: { category: true, content: true } });
    const execution = await runSilverBoutiqueJewelleryAgent(body, { systemPrompt: version.systemPrompt, memory: memories.map((m) => "[" + m.category + "] " + m.content) });
    const savedRun = await db.agentRun.create({ data: { businessId: session.businessId, agentId: agent.id, versionId: version.id, input: body as object, output: execution.result as object, createdById: session.staffId, status: "NEEDS_REVIEW" } });
    return NextResponse.json({ agent: SILVER_BOUTIQUE_AGENT.name, provider: execution.provider, runId: savedRun.id, version: version.version, result: execution.result });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") return NextResponse.json({ error: "Please sign in again to use Agent Studio." }, { status: 401 });
    if (error instanceof Error && error.name === "ZodError") return NextResponse.json({ error: "Please check the design brief fields and try again." }, { status: 400 });
    if (error instanceof Error && error.name === "JewelleryAgentConfigurationError") return NextResponse.json({ error: error.message }, { status: 503 });
    console.error("Jewellery design agent failed:", error);
    return NextResponse.json({ error: "The design agent could not complete this request. Please retry." }, { status: 502 });
  }
}
