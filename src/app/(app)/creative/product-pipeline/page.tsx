import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { JewelleryProductPipeline } from "./studio";
import { JewelleryManufacturingHandoff } from "./manufacturing";
export default async function JewelleryProductPipelinePage(){
 const session=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(session.roles))return <p className="text-sm text-stone-500">You don&apos;t have access to the Jewellery Product Pipeline.</p>;
 return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Baza AI · Phase 2E</p><h1 className="page-title">Jewellery Design-to-Product Pipeline</h1><p className="mt-1 max-w-3xl text-sm text-stone-500">Turn approved visual concepts into accurate Shopify listing drafts, then create unpublished products after both human approvals.</p></div><JewelleryProductPipeline/><JewelleryManufacturingHandoff/></div>;
}
