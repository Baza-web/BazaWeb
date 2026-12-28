import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { CollectionStudio } from "./studio";

export default async function CollectionStudioPage(){
 const session=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(session.roles))return <p className="text-sm text-stone-500">You don&apos;t have access to Collection Studio.</p>;
 return <div className="space-y-6">
  <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Baza Content Engine</p><h1 className="page-title">Brand Collection Studio</h1><p className="mt-1 max-w-3xl text-sm text-stone-500">Brainstorm, research and prepare customer-facing Shopify collection concepts for each Baza brand. Suggestions remain drafts until reviewed.</p></div>
  <CollectionStudio/>
 </div>;
}
