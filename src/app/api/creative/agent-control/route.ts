import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub, canManageBrands } from "@/lib/rbac";

const createSchema=z.object({name:z.string().trim().min(2).max(100),slug:z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),description:z.string().trim().max(500).optional(),brandId:z.string().optional().nullable(),systemPrompt:z.string().min(20).max(12000),changeNote:z.string().max(500).optional()});
export async function GET(){
 try{const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Forbidden"},{status:403});
 const agents=await db.agentDefinition.findMany({where:{businessId:s.businessId},include:{brand:{select:{id:true,name:true}},versions:{orderBy:{version:"desc"},take:1,select:{id:true,version:true,changeNote:true,createdAt:true}},_count:{select:{runs:true,memories:true}}},orderBy:{updatedAt:"desc"}});
 return NextResponse.json({agents});}catch(e){return NextResponse.json({error:"Unauthenticated"},{status:401});}
}
export async function POST(req:Request){
 try{const s=await requireSession();if(!canManageBrands(s.roles))return NextResponse.json({error:"Only Owner/Admin can create agents and prompt versions."},{status:403});
 const raw=await req.json();const data=createSchema.parse(raw);
 if(data.brandId){const brand=await db.brand.findFirst({where:{id:data.brandId,businessId:s.businessId},select:{id:true}});if(!brand)return NextResponse.json({error:"Brand not found in this business."},{status:404});}
 const agent=await db.$transaction(async tx=>{
  const created=await tx.agentDefinition.create({data:{businessId:s.businessId,brandId:data.brandId||null,name:data.name,slug:data.slug,description:data.description,createdById:s.staffId}});
  const version=await tx.agentVersion.create({data:{businessId:s.businessId,agentId:created.id,version:1,systemPrompt:data.systemPrompt,changeNote:data.changeNote??"Initial version",createdById:s.staffId}});
  return {agent:created,version};
 });
 return NextResponse.json(agent,{status:201});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid agent details."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to create agent."},{status:500});}
}
