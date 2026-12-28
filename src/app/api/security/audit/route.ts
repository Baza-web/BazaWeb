import {NextResponse} from "next/server";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireTenantSession} from "@/lib/auth";
import {canManageStaff} from "@/lib/rbac";
import {getRoleSecurityMatrix} from "@/lib/rbac";
import {writeSecurityAuditEvent} from "@/lib/securityAudit";

export const runtime="nodejs";
const reviewSchema=z.object({action:z.literal("record_review"),resourceType:z.enum(["ACCESS_REVIEW","TENANT_REVIEW","SECURITY_EXCEPTION"]),resourceId:z.string().max(120).optional(),outcome:z.enum(["SUCCESS","DENIED","FAILED"]).default("SUCCESS"),reason:z.string().trim().min(8).max(1000),metadata:z.record(z.string(),z.unknown()).optional()});
export async function GET(){
 try{
  const s=await requireTenantSession();
  if(!canManageStaff(s.roles))return NextResponse.json({error:"Owner/Admin security access required."},{status:403});
  const [events,staff,branches]=await Promise.all([
   db.securityAuditEvent.findMany({where:{businessId:s.businessId},orderBy:{createdAt:"desc"},take:200,include:{actor:{select:{id:true,name:true,email:true,role:true,additionalRoles:true}}}}),
   db.staff.findMany({where:{businessId:s.businessId,deletedAt:null},select:{id:true,name:true,email:true,role:true,additionalRoles:true,branchId:true,active:true},orderBy:{name:"asc"},take:1000}),
   db.branch.findMany({where:{businessId:s.businessId},select:{id:true,name:true},take:500})
  ]);
  return NextResponse.json({events,staff,branches,roleMatrix:getRoleSecurityMatrix(),summary:{staff:staff.length,inactive:staff.filter(x=>!x.active).length,events:events.length,denied:events.filter(x=>x.outcome==="DENIED").length}});
 }catch(e){return NextResponse.json({error:e instanceof Error&&e.message==="UNAUTHENTICATED"?"Authentication required.":"Unable to load security audit."},{status:e instanceof Error&&e.message==="UNAUTHENTICATED"?401:500});}
}
export async function POST(request:Request){
 try{
  const s=await requireTenantSession();
  if(!canManageStaff(s.roles))return NextResponse.json({error:"Owner/Admin security access required."},{status:403});
  const d=reviewSchema.parse(await request.json());
  const event=await writeSecurityAuditEvent({businessId:s.businessId,actorStaffId:s.staffId,action:"SECURITY_REVIEW_RECORDED",resourceType:d.resourceType,resourceId:d.resourceId,outcome:d.outcome,reason:d.reason,ipAddress:request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||null,userAgent:request.headers.get("user-agent"),metadata:d.metadata});
  return NextResponse.json({success:true,event:{id:event.id,action:event.action,resourceType:event.resourceType,outcome:event.outcome,createdAt:event.createdAt}});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid security review record.",details:e.issues},{status:400});const unauth=e instanceof Error&&e.message==="UNAUTHENTICATED";return NextResponse.json({error:unauth?"Authentication required.":"Unable to record security review."},{status:unauth?401:500});}
}
