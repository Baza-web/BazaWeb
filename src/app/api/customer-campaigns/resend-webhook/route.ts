import {NextResponse} from "next/server";
import {createHmac,timingSafeEqual} from "node:crypto";
import {db} from "@/lib/db";
export const runtime="nodejs";
function verify(body:string,id:string,timestamp:string,signature:string,secret:string){
 try{
  const key=Buffer.from(secret.replace(/^whsec_/,""),"base64");
  const expected=createHmac("sha256",key).update(`${id}.${timestamp}.${body}`).digest();
  const candidates=signature.split(" ").map(x=>x.split(",")).filter(x=>x.length===2&&x[0]==="v1").map(x=>Buffer.from(x[1],"base64"));
  return candidates.some(candidate=>candidate.length===expected.length&&timingSafeEqual(candidate,expected));
 }catch{return false;}
}
export async function POST(req:Request){
 const secret=process.env.RESEND_WEBHOOK_SECRET;
 const id=req.headers.get("svix-id")??"",timestamp=req.headers.get("svix-timestamp")??"",signature=req.headers.get("svix-signature")??"";
 const body=await req.text();
 if(!secret||!id||!timestamp||!signature||!verify(body,id,timestamp,signature,secret))return new NextResponse("Forbidden",{status:403});
 if(Math.abs(Date.now()/1000-Number(timestamp))>5*60)return new NextResponse("Expired webhook timestamp",{status:400});
 let event:any;try{event=JSON.parse(body)}catch{return new NextResponse("Invalid JSON",{status:400})}
 const providerId=event?.data?.email_id;
 if(typeof providerId!=="string")return NextResponse.json({ok:true});
 const row=await db.customerCampaignDelivery.findFirst({where:{providerMessageId:providerId,channel:"EMAIL"}});
 if(!row)return NextResponse.json({ok:true});
 const at=event.created_at?new Date(event.created_at):new Date();
 const type=String(event.type??"");
 if(type==="email.delivered")await db.customerCampaignDelivery.update({where:{id:row.id},data:{status:"DELIVERED",deliveredAt:at}});
 else if(type==="email.bounced"||type==="email.failed")await db.customerCampaignDelivery.update({where:{id:row.id},data:{status:"FAILED",failedAt:at,errorMessage:String(event.data?.bounce?.message??event.data?.message??type).slice(0,500)}});
 return NextResponse.json({ok:true});
}
