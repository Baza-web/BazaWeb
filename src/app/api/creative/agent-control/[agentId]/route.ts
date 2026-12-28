import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canManageBrands, canAccessCreativeHub } from "@/lib/rbac";
const versionSchema=z.object({systemPrompt:z.string().min(20).max(12000),userPrompt:z.string().max(8000).optional(),changeNote:z.string().trim().min(3).max(500)});
const memorySchema=z.object({category:z.string().trim().min(2).max(60),content:z.string().trim().min(5).max(3000),sourceNote:z.string().trim().max(500).optional()});
export async function GET(_req:Request,{params}:{params:Promise<{agentId:string}>}){
 try{const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Forbidden"},{status:403});const {agentId}=await params;
 const agent=await db.agentDefinition.findFirst({where:{id:agentId,businessId:s.businessId},include:{versions:{orderBy:{version:"desc"}},memories:{orderBy:{updatedAt:"desc"}},runs:{orderBy:{createdAt:"desc"},take:30,include:{reviews:{orderBy:{createdAt:"desc"},include:{reviewer:{select:{name:true,email:true}}}},version:{select:{version:true}},createdBy:{select:{name:true}}}}}});
 if(!agent)return NextResponse.json({error:"Agent not found."},{status:404});
 return NextResponse.json({agent});
 }catch(e){return NextResponse.json({error:e instanceof Error&&e.message==="UNAUTHENTICATED"?"Please sign in.":"Unable to load agent."},{status:401});}
}
export async function POST(req:Request,{params}:{params:Promise<{agentId:string}>}){
 try{const s=await requireSession();if(!canManageBrands(s.roles))return NextResponse.json({error:"Only Owner/Admin can create versions or edit agent memory."},{status:403});
 const {agentId}=await params;const raw=await req.json();const kind=raw?.kind;
 const agent=await db.agentDefinition.findFirst({where:{id:agentId,businessId:s.businessId},select:{id:true}});
 if(!agent)return NextResponse.json({error:"Agent not found."},{status:404});
 if(kind==="VERSION"){
  const d=versionSchema.parse(raw);const latest=await db.agentVersion.findFirst({where:{agentId,businessId:s.businessId},orderBy:{version:"desc"},select:{version:true}});
  const version=await db.agentVersion.create({data:{businessId:s.businessId,agentId,version:(latest?.version??0)+1,systemPrompt:d.systemPrompt,userPrompt:d.userPrompt,changeNote:d.changeNote,createdById:s.staffId}});
  return NextResponse.json({version},{status:201});
 }
 if(kind==="MEMORY"){
  const d=memorySchema.parse(raw);const memory=await db.agentMemory.create({data:{businessId:s.businessId,agentId,category:d.category,content:d.content,sourceNote:d.sourceNote,createdById:s.staffId}});
  return NextResponse.json({memory},{status:201});
 }
 return NextResponse.json({error:"Unknown agent update type."},{status:400});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Please check the version or memory details."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to update agent."},{status:500});}
}
