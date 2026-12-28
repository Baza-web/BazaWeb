import {NextResponse} from "next/server";
import {db} from "@/lib/db";
export const runtime="nodejs";
const WINDOW_MS=24*60*60*1000;
export async function POST(req:Request){
 const secret=process.env.WHATSAPP_EXECUTION_CRON_SECRET;
 if(!secret||req.headers.get("authorization")!==`Bearer ${secret}`)return NextResponse.json({error:"Forbidden"},{status:403});
 const token=process.env.WHATSAPP_ACCESS_TOKEN;
 if(!token)return NextResponse.json({error:"WhatsApp provider is not configured."},{status:503});
 const now=new Date();
 const due=await db.whatsAppFollowUp.findMany({where:{status:"APPROVED",OR:[{scheduledAt:null},{scheduledAt:{lte:now}}]},include:{conversation:true,business:{select:{id:true,whatsappPhoneNumberId:true}}},orderBy:{createdAt:"asc"},take:20});
 const results=[];
 for(const f of due){
  const claim=await db.whatsAppFollowUp.updateMany({where:{id:f.id,businessId:f.businessId,status:"APPROVED"},data:{status:"SENDING",lastError:null}});
  if(claim.count!==1)continue;
  const consentOK=!!(f.conversation.consentVerifiedAt&&f.conversation.consentSource&&f.conversation.consentCapturedAt&&f.conversation.consentEvidenceRef);
  const withinWindow=now.getTime()-f.conversation.lastInboundAt.getTime()<=WINDOW_MS;
  let payload:any;
  if(!consentOK){await db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"FAILED",lastError:"Consent evidence is incomplete or has been revoked."}});results.push({id:f.id,status:"FAILED",reason:"CONSENT"});continue;}
  if(!f.business.whatsappPhoneNumberId){await db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"FAILED",lastError:"Business WhatsApp phone number ID is not configured."}});results.push({id:f.id,status:"FAILED",reason:"PHONE_ID"});continue;}
  if(withinWindow&&!f.templateRequired){
   payload={messaging_product:"whatsapp",recipient_type:"individual",to:f.conversation.phoneE164.replace(/\D/g,""),type:"text",text:{preview_url:false,body:f.message}};
  }else{
   const template=await db.whatsAppMessageTemplate.findFirst({where:{businessId:f.businessId,name:f.templateName??"",enabled:true,metaStatus:"APPROVED"},select:{name:true,language:true,components:true}});
   if(!template){await db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"FAILED",lastError:"No enabled, Meta-approved template matches this follow-up."}});results.push({id:f.id,status:"FAILED",reason:"TEMPLATE"});continue;}
   payload={messaging_product:"whatsapp",recipient_type:"individual",to:f.conversation.phoneE164.replace(/\D/g,""),type:"template",template:{name:template.name,language:{code:template.language},components:template.components}};
  }
  const attempt=(await db.whatsAppDeliveryLog.count({where:{followUpId:f.id}}))+1;
  try{
   const response=await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_API_VERSION||"v21.0"}/${f.business.whatsappPhoneNumberId}/messages`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const data=await response.json();
   if(!response.ok){const err=String(data?.error?.message??"WhatsApp provider rejected the message").slice(0,500);await db.whatsAppDeliveryLog.create({data:{businessId:f.businessId,followUpId:f.id,attempt,status:"FAILED",errorCode:String(data?.error?.code??""),errorMessage:err,failedAt:new Date(),rawStatus:data}});await db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"FAILED",lastError:err}});results.push({id:f.id,status:"FAILED"});continue;}
   const messageId=data?.messages?.[0]?.id;
   if(typeof messageId!=="string"){await db.whatsAppDeliveryLog.create({data:{businessId:f.businessId,followUpId:f.id,attempt,status:"UNKNOWN",errorMessage:"Provider accepted request without returning a message ID.",sentAt:new Date(),rawStatus:data}});await db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"FAILED",lastError:"Provider response lacked a message ID; do not retry automatically."}});results.push({id:f.id,status:"UNKNOWN"});continue;}
   await db.$transaction([db.whatsAppDeliveryLog.create({data:{businessId:f.businessId,followUpId:f.id,attempt,status:"SENT",providerMessageId:messageId,sentAt:new Date(),rawStatus:data}}),db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"SENT",sentAt:new Date(),providerMessageId:messageId,lastError:null}})]);
   results.push({id:f.id,status:"SENT"});
  }catch(e){const err=e instanceof Error?e.message:"Network error; provider acceptance is unknown.";await db.whatsAppDeliveryLog.create({data:{businessId:f.businessId,followUpId:f.id,attempt,status:"UNKNOWN",errorMessage:err.slice(0,500),failedAt:new Date()}});await db.whatsAppFollowUp.update({where:{id:f.id},data:{status:"FAILED",lastError:"Delivery outcome unknown; manual reconciliation required. No automatic retry."}});results.push({id:f.id,status:"UNKNOWN"});}
 }
 return NextResponse.json({processed:results.length,results});
}
