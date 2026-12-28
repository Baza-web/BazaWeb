import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
const schema=z.object({agentId:z.string().min(1),versionId:z.string().min(1),input:z.unknown(),output:z.unknown()});
export async function POST(req:Request){
 try{const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Forbidden"},{status:403});
 const d=schema.parse(await req.json());
 const version=await db.agentVersion.findFirst({where:{id:d.versionId,agentId:d.agentId,businessId:s.businessId},select:{id:true}});
 if(!version)return NextResponse.json({error:"Agent version not found."},{status:404});
 const agent=await db.agentDefinition.findFirst({where:{id:d.agentId,businessId:s.businessId,status:"ACTIVE"},select:{id:true}});
 if(!agent)return NextResponse.json({error:"Agent not found or archived."},{status:404});
 const run=await db.agentRun.create({data:{businessId:s.businessId,agentId:d.agentId,versionId:d.versionId,input:d.input as object,output:d.output as object,createdById:s.staffId,status:"NEEDS_REVIEW"}});
 return NextResponse.json({run},{status:201});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid run payload."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to save agent run."},{status:500});}
}
