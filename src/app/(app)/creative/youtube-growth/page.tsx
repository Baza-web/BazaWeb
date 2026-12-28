import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canAccessCreativeHub, canManageSalesTargets } from "@/lib/rbac";
import YouTubeGrowthClient from "./YouTubeGrowthClient";
export default async function YouTubeGrowthPage(){
 const s=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(s.roles))return <p className="p-6 text-sm text-stone-500">You do not have access to YouTube Growth Intelligence.</p>;
 const brands=await db.brand.findMany({where:{businessId:s.businessId,active:true},select:{id:true,name:true},orderBy:{name:"asc"}});
 return <YouTubeGrowthClient brands={brands} initialBrandId={brands[0]?.id||""} canManage={canManageSalesTargets(s.roles)}/>;
}
