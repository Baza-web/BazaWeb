import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {db} from "@/lib/db";
export const runtime="nodejs";
export async function GET(req:Request){
 const token=new URL(req.url).searchParams.get("token")??"";
 if(!/^[a-f0-9]{48}$/.test(token))return new NextResponse("Invalid unsubscribe link",{status:400});
 const tokenHash=createHash("sha256").update(token).digest("hex");
 const delivery=await db.customerCampaignDelivery.findFirst({where:{unsubscribeTokenHash:tokenHash,channel:"EMAIL"}});
 if(!delivery)return new NextResponse("This unsubscribe link is invalid or has already expired.",{status:404});
 const latest=await db.customerConsentEvent.findFirst({where:{businessId:delivery.businessId,customerId:delivery.customerId,channel:"EMAIL",purpose:"MARKETING"},orderBy:[{capturedAt:"desc"},{createdAt:"desc"}]});
 if(latest?.status!=="WITHDRAWN")await db.customerConsentEvent.create({data:{businessId:delivery.businessId,customerId:delivery.customerId,channel:"EMAIL",purpose:"MARKETING",status:"WITHDRAWN",source:"EMAIL_ONE_CLICK_UNSUBSCRIBE",evidenceRef:`campaign-delivery:${delivery.id}`,capturedAt:new Date(),recordedById:"system:email-unsubscribe"}});
 return new NextResponse("You have been unsubscribed from marketing emails.",{status:200,headers:{"Content-Type":"text/plain; charset=utf-8"}});
}
