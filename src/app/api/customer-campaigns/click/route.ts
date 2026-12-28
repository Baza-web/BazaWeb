import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {db} from "@/lib/db";
export const runtime="nodejs";
export async function GET(req:Request){
 const token=new URL(req.url).searchParams.get("token")??"";
 if(!/^[a-f0-9]{48}$/.test(token))return new NextResponse("Invalid link",{status:400});
 const row=await db.customerCampaignDelivery.findFirst({where:{clickTokenHash:createHash("sha256").update(token).digest("hex"),channel:"EMAIL"},include:{campaign:{select:{clickUrl:true}}}});
 if(!row||!row.campaign.clickUrl)return new NextResponse("This campaign link is unavailable.",{status:404});
 await db.customerCampaignDelivery.update({where:{id:row.id},data:{clickedAt:row.clickedAt??new Date(),status:row.status==="SENT"||row.status==="DELIVERED"?"CLICKED":row.status}});
 return NextResponse.redirect(row.campaign.clickUrl,302);
}
