import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { VisualDesignStudio } from "./studio";
export default async function VisualDesignPage(){
 const session=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(session.roles))return <p className="text-sm text-stone-500">You don&apos;t have access to Visual AI Design Studio.</p>;
 return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">Baza AI · Phase 2D</p><h1 className="page-title">Visual AI Design Studio</h1><p className="mt-1 max-w-3xl text-sm text-stone-500">Turn an approved design brief into visual concepts. Every generated image is saved as a review draft and linked to its agent prompt version.</p></div><VisualDesignStudio/></div>;
}
