import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { JewelleryDesignStudio } from "./studio";

export default async function AgentStudioPage() {
  const session = await requireSessionOrRedirect();
  if (!canAccessCreativeHub(session.roles)) return <p className="text-sm text-stone-500">You don&apos;t have access to Agent Studio.</p>;
  return <div className="space-y-6">
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Baza AI • Phase 2B</p>
      <h1 className="page-title">Agent Studio</h1>
      <p className="mt-1 max-w-3xl text-sm text-stone-500">Develop personalized jewellery concepts for Silver Boutique. Every result is a design proposal for jeweller review — not an approved quotation or manufacturing instruction.</p>
    </div>
    <JewelleryDesignStudio />
  </div>;
}
