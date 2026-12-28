import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { syncYouTubeBrandAnalytics } from "@/lib/youtubeAnalytics";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(request:Request){
  const secret=process.env.CRON_TOKEN;if(!secret)return NextResponse.json({error:"CRON_TOKEN is not configured."},{status:500});
  if(new URL(request.url).searchParams.get("token")!==secret)return NextResponse.json({error:"Forbidden"},{status:403});
  const accounts=await db.brandSocialAccount.findMany({where:{platform:"YOUTUBE"},select:{brandId:true,businessId:true},take:30});
  const results:any[]=[];
  for(const account of accounts){try{results.push({...await syncYouTubeBrandAnalytics(account.brandId,account.businessId),brandId:account.brandId,success:true});}catch(e){const message=e instanceof Error?e.message:"YouTube analytics sync failed.";await db.brandSocialAccount.updateMany({where:{brandId:account.brandId,platform:"YOUTUBE"},data:{lastError:message}});results.push({brandId:account.brandId,success:false,error:message});}}
  return NextResponse.json({processed:accounts.length,results});
}
