import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { generateProductListing } from "@/lib/agents/jewellery-product-listing";

export const runtime="nodejs";
export const maxDuration=60;
const schema=z.object({visualRunId:z.string().min(1),facts:z.record(z.string(),z.string().max(500)).default({})});
export async function GET(){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const runs=await db.agentRun.findMany({where:{businessId:s.businessId,status:"APPROVED"},include:{agent:{include:{brand:{select:{id:true,name:true}}}},version:{select:{version:true}},reviews:{where:{decision:"APPROVED"},orderBy:{createdAt:"desc"},take:1}},orderBy:{updatedAt:"desc"},take:100});
  const visuals=runs.filter(r=>{const o=r.output as Record<string,unknown>;return typeof o.imageUrl==="string"&&r.agent.brand!==null;}).map(r=>({id:r.id,agentId:r.agentId,agentName:r.agent.name,brandId:r.agent.brand?.id,brandName:r.agent.brand?.name,version:r.version.version,imageUrl:(r.output as Record<string,string>).imageUrl,style:(r.output as Record<string,string>).style,brief:(r.output as Record<string,string>).brief,createdAt:r.createdAt}));
  const productDrafts=await db.productDraft.findMany({where:{businessId:s.businessId},include:{brand:{select:{name:true}},listingRun:{select:{id:true,status:true,output:true,createdAt:true}}},orderBy:{createdAt:"desc"},take:50});
  const sourceIds=productDrafts.map(p=>p.sourceVisualRunId);
  const approvedSourceIds=new Set((await db.agentRun.findMany({where:{id:{in:sourceIds},businessId:s.businessId,status:"APPROVED"},select:{id:true}})).map(v=>v.id));
  const listings=productDrafts.map(p=>({id:p.id,listingRunId:p.listingRunId,brandName:p.brand.name,status:p.listingRun.status,listing:p.listingRun.output,sourceVisualRunId:p.sourceVisualRunId,sourceVisualApproved:approvedSourceIds.has(p.sourceVisualRunId),shopifyProductGid:p.shopifyProductGid,shopifyAdminUrl:p.shopifyAdminUrl,createdAt:p.createdAt}));
  return NextResponse.json({visuals,listings});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to load approved visual concepts."},{status:500});}
}
export async function POST(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  if(Number(request.headers.get("content-length")??0)>16000)return NextResponse.json({error:"Product brief too large."},{status:413});
  const d=schema.parse(await request.json());
  const visual=await db.agentRun.findFirst({where:{id:d.visualRunId,businessId:s.businessId,status:"APPROVED"},include:{agent:{include:{brand:true}},version:true}});
  if(!visual||!visual.agent.brand)return NextResponse.json({error:"Select an approved visual belonging to a brand in this business."},{status:404});
  const output=visual.output as Record<string,unknown>;
  if(typeof output.imageUrl!=="string"||typeof output.brief!=="string")return NextResponse.json({error:"The selected run is not a valid visual design."},{status:400});
  const result=await generateProductListing({brand:visual.agent.brand.name,visualBrief:output.brief,visualStyle:String(output.style??"Jewellery concept"),designConcept:JSON.stringify(output),facts:d.facts});
  const draftRun=await db.agentRun.create({data:{businessId:s.businessId,agentId:visual.agentId,versionId:visual.versionId,input:{sourceVisualRunId:visual.id,confirmedFacts:d.facts,visualImageUrl:output.imageUrl} as object,output:{kind:"PRODUCT_LISTING_DRAFT",...result.listing,provider:result.provider,reviewStatus:"NEEDS_REVIEW",sourceVisualRunId:visual.id} as object,createdById:s.staffId,status:"NEEDS_REVIEW"}});
  await db.productDraft.create({data:{businessId:s.businessId,brandId:visual.agent.brand.id,listingRunId:draftRun.id,sourceVisualRunId:visual.id,createdById:s.staffId}});
  return NextResponse.json({runId:draftRun.id,listing:result.listing,provider:result.provider,reviewStatus:"NEEDS_REVIEW"},{status:201});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Check the selected visual and product facts."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});if(e instanceof Error&&e.message.startsWith("AI is not configured"))return NextResponse.json({error:e.message},{status:503});console.error("Product listing generation failed:",e);return NextResponse.json({error:"Unable to generate product listing."},{status:502});}
}
