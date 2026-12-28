import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { AgentControlCentre } from "./studio";
export default async function AgentControlPage(){
 const session=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(session.roles))return <p className="text-sm text-stone-500">You don&apos;t have access to Agent Control Centre.</p>;
 return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Baza AI · Phase 2C</p><h1 className="page-title">Agent Memory, Versions & Approval</h1><p className="mt-1 max-w-3xl text-sm text-stone-500">Manage reusable agents, immutable prompt versions, curated memory and human review decisions within this business.</p></div><AgentControlCentre/></div>;
}
