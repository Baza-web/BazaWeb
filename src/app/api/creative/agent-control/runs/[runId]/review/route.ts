import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canManageBrands } from "@/lib/rbac";
const schema=z.object({decision:z.enum(["APPROVED","REJECTED","REVISION_REQUESTED"]),comment:z.string().trim().max(1500).optional()});
export async function POST(req:Request,{params}:{params:Promise<{runId:string}>}){
 try{const s=await requireSession();if(!canManageBrands(s.roles))return NextResponse.json({error:"Only Owner/Admin can approve agent outputs."},{status:403});
 const {runId}=await params;const d=schema.parse(await req.json());
 const run=await db.agentRun.findFirst({where:{id:runId,businessId:s.businessId},select:{id:true,status:true}});
 if(!run)return NextResponse.json({error:"Run not found."},{status:404});
 if(run.status!=="NEEDS_REVIEW")return NextResponse.json({error:"This run has already been decided. Create a new run for another review."},{status:409});
 const status=d.decision==="APPROVED"?"APPROVED":d.decision==="REJECTED"?"REJECTED":"NEEDS_REVIEW";
 const result=await db.$transaction(async tx=>{
  const claimed=await tx.agentRun.updateMany({where:{id:runId,businessId:s.businessId,status:"NEEDS_REVIEW"},data:{status}});
  if(claimed.count!==1)throw new Error("REVIEW_ALREADY_DECIDED");
  const review=await tx.agentReview.create({data:{businessId:s.businessId,runId,decision:d.decision,comment:d.comment,reviewerId:s.staffId}});
  return {review};
 });
 return NextResponse.json(result);
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid review decision."},{status:400});if(e instanceof Error&&e.message==="REVIEW_ALREADY_DECIDED")return NextResponse.json({error:"This run was reviewed by someone else. Refresh the queue."},{status:409});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to record review."},{status:500});}
}
