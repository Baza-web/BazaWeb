import {db} from "@/lib/db";
import {requireSessionOrRedirect} from "@/lib/auth";
import {canAccessCreativeHub,canManageSalesTargets} from "@/lib/rbac";
import ExperimentClient from "./ExperimentClient";
export default async function YouTubeExperimentsPage(){
 const s=await requireSessionOrRedirect();
 if(!canAccessCreativeHub(s.roles))return <p className="p-6 text-sm">You do not have access to this workspace.</p>;
 const brands=await db.brand.findMany({where:{businessId:s.businessId,active:true},select:{id:true,name:true},orderBy:{name:"asc"}});
 return <ExperimentClient brands={brands} initialBrandId={brands[0]?.id||""} canManage={canManageSalesTargets(s.roles)}/>;
}
