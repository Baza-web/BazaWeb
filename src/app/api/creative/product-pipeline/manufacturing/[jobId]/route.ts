import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canManageRepairs, canEditDeleteRepairs } from "@/lib/rbac";

export const runtime="nodejs";
const schema=z.object({
 status:z.enum(["SPECIFICATION_REVIEW","READY_FOR_WORKSHOP","IN_PROGRESS","QUALITY_CHECK","REVISION_REQUIRED","QC_PASSED","COMPLETED","ON_HOLD"]).optional(),
 actualMaterials:z.object({metalWeightG:z.number().positive().max(10000).nullable().optional(),gemstoneCarat:z.number().positive().max(1000).nullable().optional(),recordedAt:z.string().datetime().optional()}).optional(),
 qcChecklist:z.array(z.object({key:z.string().min(1).max(40),label:z.string().min(1).max(160),checked:z.boolean()})).max(20).optional(),
 qcNotes:z.string().trim().max(2500).optional(),
});
const transitions:Record<string,string[]>={SPECIFICATION_REVIEW:["READY_FOR_WORKSHOP","ON_HOLD"],READY_FOR_WORKSHOP:["IN_PROGRESS","ON_HOLD"],IN_PROGRESS:["QUALITY_CHECK","ON_HOLD"],QUALITY_CHECK:["QC_PASSED","REVISION_REQUIRED","ON_HOLD"],REVISION_REQUIRED:["IN_PROGRESS","QUALITY_CHECK","ON_HOLD"],QC_PASSED:["COMPLETED"],ON_HOLD:["SPECIFICATION_REVIEW","READY_FOR_WORKSHOP","IN_PROGRESS"],COMPLETED:[]};
export async function PATCH(request:Request,{params}:{params:Promise<{jobId:string}>}){
 try{
  const s=await requireSession();const {jobId}=await params;const d=schema.parse(await request.json());
  const job=await db.manufacturingJob.findFirst({where:{id:jobId,businessId:s.businessId},include:{order:true}});
  if(!job)return NextResponse.json({error:"Manufacturing job not found."},{status:404});
  const manager=canManageRepairs(s.roles),assigned=job.assignedStaffId===s.staffId;
  if(!manager&&!assigned)return NextResponse.json({error:"You can only update workshop jobs assigned to you."},{status:403});
  if(d.status){
   if(!transitions[job.status].includes(d.status))return NextResponse.json({error:`Invalid workshop transition: ${job.status} → ${d.status}.`},{status:409});
   if(d.status==="QC_PASSED"&&!canEditDeleteRepairs(s.roles))return NextResponse.json({error:"Only Owner/Admin can sign off final quality control."},{status:403});
   if(d.status==="COMPLETED"&&!canEditDeleteRepairs(s.roles))return NextResponse.json({error:"Only Owner/Admin can complete a manufacturing job."},{status:403});
   if(d.status==="QC_PASSED"){
    const checks=d.qcChecklist??job.qcChecklist as Array<{checked:boolean}>;
    if(!Array.isArray(checks)||checks.length===0||checks.some(c=>!c.checked))return NextResponse.json({error:"Complete every QC checklist item before passing final QC."},{status:400});
   }
  }
  const updated=await db.$transaction(async tx=>{
   const next=await tx.manufacturingJob.update({where:{id:job.id},data:{...(d.status?{status:d.status}:{}),...(d.actualMaterials?{actualMaterials:d.actualMaterials as object}:{}),...(d.qcChecklist?{qcChecklist:d.qcChecklist as object}:{}),...(d.qcNotes!==undefined?{qcNotes:d.qcNotes}:{}),...(d.status==="READY_FOR_WORKSHOP"?{approvedAt:new Date()}:{}),...(d.status==="COMPLETED"?{completedAt:new Date()}:{})}});
   if(d.status){
    const orderStatus=d.status==="IN_PROGRESS"?"IN_PRODUCTION":d.status==="QUALITY_CHECK"?"QUALITY_CHECK":d.status==="REVISION_REQUIRED"?"REVISION_REQUIRED":d.status==="QC_PASSED"?"APPROVED":d.status==="COMPLETED"?"COMPLETED":d.status==="ON_HOLD"?"ON_HOLD":d.status==="READY_FOR_WORKSHOP"?"ORDER_CONFIRMED":undefined;
    if(orderStatus)await tx.order.update({where:{id:job.orderId},data:{status:orderStatus,...(orderStatus==="COMPLETED"?{completedAt:new Date()}:{})}});
    if(orderStatus)await tx.orderStatusHistory.create({data:{businessId:s.businessId,orderId:job.orderId,fromStatus:job.order.status,toStatus:orderStatus,reason:"Manufacturing handoff status updated.",changedById:s.staffId}});
   }
   return next;
  });
  return NextResponse.json({jobId:updated.id,status:updated.status,updatedAt:updated.updatedAt});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid workshop update."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to update workshop job."},{status:500});}
}
