import {NextResponse} from "next/server";
import {db} from "@/lib/db";
import {syncBrandMarketingAnalytics} from "@/lib/marketingAnalyticsSync";
export const runtime="nodejs";
export const maxDuration=300;
export async function GET(request:Request){
 const secret=process.env.CRON_TOKEN;if(!secret)return NextResponse.json({error:"CRON_TOKEN is not configured."},{status:500});
 const supplied=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"")||new URL(request.url).searchParams.get("token");
 if(supplied!==secret)return NextResponse.json({error:"Forbidden"},{status:403});
 const accounts=await db.brandSocialAccount.findMany({where:{platform:{in:["INSTAGRAM","FACEBOOK","YOUTUBE"]}},select:{brandId:true,businessId:true},distinct:["brandId"],take:50});
 const results:any[]=[];for(const account of accounts){try{results.push({success:true,...await syncBrandMarketingAnalytics(account.brandId,account.businessId)});}catch(e){results.push({success:false,brandId:account.brandId,error:e instanceof Error?e.message:"Sync failed"});}}
 return NextResponse.json({processed:accounts.length,success:results.filter(x=>x.success).length,failed:results.filter(x=>!x.success).length,results});
}
