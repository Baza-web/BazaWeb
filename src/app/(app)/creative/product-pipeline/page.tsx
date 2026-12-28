import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub, canViewCost, canManagePurchasing, canManageRepairs, canCreateOrders } from "@/lib/rbac";
import { JewelleryProductPipeline } from "./studio";
import { JewelleryManufacturingHandoff } from "./manufacturing";
import { JewelleryCostingEngine } from "./costing";
import { JewelleryMaterialsLedger } from "./materials";
import { JewelleryWorkshopReconciliation } from "./reconciliation";
import { JewelleryProductionIntelligence } from "./intelligence";
import { JewelleryWorkshopActuals } from "./actuals";
import { JewelleryCustomerDesignIntake } from "./design-intake";
export default async function JewelleryProductPipelinePage(){
 const session=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(session.roles)&&!canViewCost(session.roles)&&!canManagePurchasing(session.roles)&&!canManageRepairs(session.roles)&&!session.roles.includes("CRAFTSMAN")&&!canCreateOrders(session.roles))return <p className="text-sm text-stone-500">You don&apos;t have access to the Jewellery Product Pipeline.</p>;
 return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Baza AI · Phases 2E–2N</p><h1 className="page-title">Jewellery Design-to-Product Pipeline</h1><p className="mt-1 max-w-3xl text-sm text-stone-500">Turn approved jewellery concepts into product listings, Shopify drafts and traceable workshop manufacturing orders.</p></div><a href="/whatsapp-sales" className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">Open WhatsApp Sales Centre →</a></div>{canAccessCreativeHub(session.roles)&&<><JewelleryProductPipeline/><JewelleryManufacturingHandoff/></>}{canViewCost(session.roles)&&<JewelleryCostingEngine/>}{(canViewCost(session.roles)||canManagePurchasing(session.roles))&&<JewelleryMaterialsLedger/>}{canViewCost(session.roles)&&<><JewelleryWorkshopReconciliation/><JewelleryProductionIntelligence/></>}{(canManageRepairs(session.roles)||session.roles.includes("CRAFTSMAN")||canViewCost(session.roles))&&<JewelleryWorkshopActuals/>}{(canCreateOrders(session.roles)||canAccessCreativeHub(session.roles))&&<JewelleryCustomerDesignIntake/>}</div>;
}
