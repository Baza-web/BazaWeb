import { NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canManageRepairs } from "@/lib/rbac";

export const runtime="nodejs";
const createSchema=z.object({
 productDraftId:z.string().min(1),
 assignedStaffId:z.string().min(1),
 deadline:z.string().datetime(),
 quantity:z.number().int().min(1).max(500).default(1),
 designNotes:z.string().trim().max(2500).optional(),
 estimatedMetalType:z.enum(["SILVER","GOLD","PALLADIUM","OTHER"]).optional(),
 estimatedMetalPurity:z.string().trim().max(40).optional(),
 estimatedMetalWeightG:z.number().positive().max(10000).optional(),
 estimatedGemstoneType:z.string().trim().max(80).optional(),
 estimatedGemstoneCarat:z.number().positive().max(1000).optional(),
 estimatedLabourHours:z.number().nonnegative().max(10000).optional(),
});
function orderNumber(){return "ORD-"+Date.now().toString(36).toUpperCase()+"-"+randomBytes(4).toString("hex").toUpperCase();}
export async function GET(){
 try{
  const s=await requireSession();
  const craftspeople=await db.staff.findMany({where:{businessId:s.businessId,active:true,OR:[{role:"CRAFTSMAN"},{additionalRoles:{has:"CRAFTSMAN"}}]},select:{id:true,name:true,branchId:true},orderBy:{name:"asc"}});
  const jobs=await db.manufacturingJob.findMany({where:{businessId:s.businessId,...(canManageRepairs(s.roles)?{}:{assignedStaffId:s.staffId})},include:{order:{select:{id:true,orderNumber:true,productOrService:true,status:true,originalDeadline:true,primaryStaff:{select:{name:true}}}},assignedStaff:{select:{name:true}},productDraft:{include:{brand:{select:{name:true}},listingRun:{select:{output:true}}}}},orderBy:{createdAt:"desc"},take:100});
  const candidates=canManageRepairs(s.roles)?await db.productDraft.findMany({where:{businessId:s.businessId,manufacturingJob:null,listingRun:{is:{status:"APPROVED"}}},include:{brand:{select:{name:true}},listingRun:{select:{output:true}}},orderBy:{createdAt:"desc"},take:50}):[];
  const approvedVisualIds=new Set((await db.agentRun.findMany({where:{id:{in:candidates.map(c=>c.sourceVisualRunId)},businessId:s.businessId,status:"APPROVED"},select:{id:true}})).map(v=>v.id));
  const approvedDrafts=candidates.filter(c=>approvedVisualIds.has(c.sourceVisualRunId)).map(c=>({id:c.id,brand:c.brand.name,title:(c.listingRun.output as Record<string,unknown>).title??"Jewellery product"}));
  return NextResponse.json({craftspeople,approvedDrafts,jobs:jobs.map(j=>({id:j.id,status:j.status,orderId:j.orderId,orderNumber:j.order.orderNumber,product:j.order.productOrService,deadline:j.order.originalDeadline,assignedStaff:j.assignedStaff.name,brand:j.productDraft.brand.name,listing:j.productDraft.listingRun.output,specSnapshot:j.specSnapshot,estimatedMaterials:j.estimatedMaterials,actualMaterials:j.actualMaterials,qcChecklist:j.qcChecklist,qcNotes:j.qcNotes,approvedAt:j.approvedAt,completedAt:j.completedAt}))});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to load manufacturing jobs."},{status:500});}
}
export async function POST(request:Request){
 try{
  const s=await requireSession();
  if(!canManageRepairs(s.roles))return NextResponse.json({error:"You do not have permission to create workshop orders."},{status:403});
  const d=createSchema.parse(await request.json());
  const draft=await db.productDraft.findFirst({where:{id:d.productDraftId,businessId:s.businessId},include:{brand:true,listingRun:true}});
  if(!draft)return NextResponse.json({error:"Product listing draft not found."},{status:404});
  if(draft.listingRun.status!=="APPROVED")return NextResponse.json({error:"The product listing must be approved before manufacturing handoff."},{status:409});
  const visual=await db.agentRun.findFirst({where:{id:draft.sourceVisualRunId,businessId:s.businessId,status:"APPROVED"},select:{id:true,output:true}});
  if(!visual)return NextResponse.json({error:"The source jewellery design must be approved before manufacturing handoff."},{status:409});
  const assigned=await db.staff.findFirst({where:{id:d.assignedStaffId,businessId:s.businessId,active:true,OR:[{role:"CRAFTSMAN"},{additionalRoles:{has:"CRAFTSMAN"}}]},select:{id:true,branchId:true}});
  if(!assigned)return NextResponse.json({error:"Choose an active craftsman from this business."},{status:400});
  const deadline=new Date(d.deadline);
  if(!Number.isFinite(deadline.getTime())||deadline<=new Date())return NextResponse.json({error:"Choose a future workshop deadline."},{status:400});
  const listing=draft.listingRun.output as Record<string,unknown>;
  const visualOutput=visual.output as Record<string,unknown>;
  const specs={brand:draft.brand.name,productTitle:listing.title??"Jewellery product",descriptionHtml:listing.descriptionHtml??"",productType:listing.productType??"Jewellery",productHighlights:listing.productHighlights??[],confirmedFacts:draft.listingRun.input,designImageUrl:visualOutput.imageUrl??null,designBrief:visualOutput.brief??"",designStyle:visualOutput.style??"",quantity:d.quantity,designNotes:d.designNotes??"",generatedAt:new Date().toISOString(),notice:"Concept specification snapshot only. Craftsman must verify dimensions, tolerances, stone setting, structural integrity and manufacturability before production."};
  const estimates={metalType:d.estimatedMetalType??null,metalPurity:d.estimatedMetalPurity??null,metalWeightG:d.estimatedMetalWeightG??null,gemstoneType:d.estimatedGemstoneType??null,gemstoneCarat:d.estimatedGemstoneCarat??null,labourHours:d.estimatedLabourHours??null,estimateNotice:"All estimates are staff-entered planning values, not AI-calculated manufacturing or costing facts."};
  const qc=[{key:"dimensions",label:"Dimensions and tolerances verified",checked:false},{key:"metal",label:"Metal type, purity and weight verified",checked:false},{key:"stone",label:"Gemstone identity, size and setting verified",checked:false},{key:"finish",label:"Surface finish and plating checked",checked:false},{key:"structure",label:"Clasp, joints and structural integrity checked",checked:false},{key:"appearance",label:"Final design matches approved reference",checked:false},{key:"photos",label:"Final QC photographs attached in Orders Handling",checked:false}];
  const created=await db.$transaction(async tx=>{
   const order=await tx.order.create({data:{businessId:s.businessId,orderNumber:orderNumber(),brandId:draft.brandId,orderType:"JEWELLERY_MANUFACTURING",productOrService:String(listing.title??"Jewellery manufacturing"),description:"Created from approved AI jewellery design and product listing.",specifications:JSON.stringify(specs),customizationRequirements:d.designNotes??null,quantity:d.quantity,department:"JEWELLERY_WORKSHOP",originalDeadline:deadline,currentDeadline:deadline,primaryStaffId:assigned.id,branchId:assigned.branchId,createdById:s.staffId,referenceImages:typeof visualOutput.imageUrl==="string"?[visualOutput.imageUrl]:[],status:"NEW_ORDER",statusHistory:{create:{toStatus:"NEW_ORDER",reason:"Created from approved Jewellery Design-to-Product Pipeline.",changedById:s.staffId,businessId:s.businessId}}}});
   const job=await tx.manufacturingJob.create({data:{businessId:s.businessId,productDraftId:draft.id,orderId:order.id,assignedStaffId:assigned.id,specSnapshot:specs,estimatedMaterials:estimates,qcChecklist:qc,createdById:s.staffId}});
   return {order,job};
  });
  return NextResponse.json({jobId:created.job.id,orderId:created.order.id,orderNumber:created.order.orderNumber,status:created.job.status,notice:"Workshop order created. The assigned craftsman must review the specification before starting production."},{status:201});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Check the workshop deadline, assigned craftsman and estimate fields."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error("Manufacturing handoff failed:",e);return NextResponse.json({error:"Unable to create workshop handoff."},{status:500});}
}
