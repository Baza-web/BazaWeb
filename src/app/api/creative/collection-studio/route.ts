import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub } from "@/lib/rbac";
import { brainstormBrandCollections } from "@/lib/agents/brand-collection-strategist";

export const runtime="nodejs";
export const maxDuration=60;
export async function POST(request:Request){
 try{
  const session=await requireSession();
  if(!canAccessCreativeHub(session.roles))return NextResponse.json({error:"You do not have permission to use the Content Engine."},{status:403});
  const length=Number(request.headers.get("content-length")??0);
  if(length>16000)return NextResponse.json({error:"Research brief is too large."},{status:413});
  const data=await brainstormBrandCollections(await request.json());
  return NextResponse.json(data);
 }catch(error){
  if(error instanceof Error&&error.name==="ZodError")return NextResponse.json({error:"Please check the brand research brief."},{status:400});
  if(error instanceof Error&&error.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in again."},{status:401});
  if(error instanceof Error&&error.message.startsWith("AI is not configured"))return NextResponse.json({error:error.message},{status:503});
  console.error("Brand collection strategy failed:",error);
  return NextResponse.json({error:error instanceof Error?error.message:"Unable to brainstorm collections."},{status:502});
 }
}
