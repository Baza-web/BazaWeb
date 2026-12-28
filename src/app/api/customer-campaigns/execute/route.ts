import {NextResponse} from "next/server";
import {createHash,randomBytes} from "node:crypto";
import {db} from "@/lib/db";
export const runtime="nodejs";
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
const esc=(v:string)=>v.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));
export async function POST(req:Request){
 const secret=process.env.CAMPAIGN_EXECUTION_CRON_SECRET;
 if(!secret||req.headers.get("authorization")!==`Bearer ${secret}`)return NextResponse.json({error:"Forbidden"},{status:403});
 const campaigns=await db.customerCampaign.findMany({where:{status:"APPROVED",recipients:{some:{status:"ELIGIBLE",deliveries:{none:{}}}}},include:{recipients:{where:{status:"ELIGIBLE",deliveries:{none:{}}},include:{customer:true},take:100}},orderBy:{approvedAt:"asc"},take:10});
 const results:any[]=[];
 for(const campaign of campaigns){
  for(const recipient of campaign.recipients){
   const live=await db.customerCampaign.findFirst({where:{id:campaign.id,businessId:campaign.businessId,status:"APPROVED"},select:{id:true,channel:true,messageBody:true,templateName:true,templateLanguage:true,clickUrl:true}});
   if(!live)break;
   const assignment=await db.marketingIncrementalityAssignment.findFirst({where:{recipientId:recipient.id,test:{campaignId:campaign.id,status:"RUNNING"}}});
   if(assignment?.arm==="HOLDOUT"){
    await db.customerCampaignRecipient.updateMany({where:{id:recipient.id,businessId:campaign.businessId,status:"ELIGIBLE"},data:{status:"SUPPRESSED",suppressionReason:"RANDOMIZED_INCREMENTALITY_HOLDOUT"}});
    results.push({recipientId:recipient.id,status:"HOLDOUT_SUPPRESSED"});continue;
   }
   const experimentAssignment=await db.customerCampaignExperimentAssignment.findFirst({where:{recipientId:recipient.id,experiment:{campaignId:campaign.id,status:"RUNNING"}},include:{variant:true}});
   const variant=experimentAssignment?.variant;
   const consent=await db.customerConsentEvent.findFirst({where:{businessId:campaign.businessId,customerId:recipient.customerId,channel:campaign.channel,purpose:"MARKETING"},orderBy:[{capturedAt:"desc"},{createdAt:"desc"}]});
   if(!consent||consent.status!=="GRANTED"){
    await db.customerCampaignRecipient.updateMany({where:{id:recipient.id,businessId:campaign.businessId,status:"ELIGIBLE"},data:{status:"SUPPRESSED",suppressionReason:"CONSENT_WITHDRAWN_BEFORE_DISPATCH",consentEventId:consent?.id??null}});
    results.push({recipientId:recipient.id,status:"SUPPRESSED"});continue;
   }
   const destination=campaign.channel==="WHATSAPP"?recipient.customer.phone:recipient.customer.email;
   if(!destination){await db.customerCampaignRecipient.updateMany({where:{id:recipient.id,status:"ELIGIBLE"},data:{status:"SUPPRESSED",suppressionReason:"MISSING_DESTINATION"}});results.push({recipientId:recipient.id,status:"SUPPRESSED"});continue;}
   const clickToken=randomBytes(24).toString("hex"),unsubscribeToken=randomBytes(24).toString("hex");
   let delivery:any;
   try{delivery=await db.customerCampaignDelivery.create({data:{businessId:campaign.businessId,campaignId:campaign.id,recipientId:recipient.id,customerId:recipient.customerId,channel:campaign.channel,status:"QUEUED",clickTokenHash:hash(clickToken),unsubscribeTokenHash:hash(unsubscribeToken)}});}
   catch(e){if((e as any)?.code==="P2002")continue;throw e;}
   const claim=await db.customerCampaignDelivery.updateMany({where:{id:delivery.id,status:"QUEUED"},data:{status:"SENDING",attemptCount:{increment:1}}});
   if(claim.count!==1)continue;
   try{
    let response:Response;
    if(campaign.channel==="WHATSAPP"){
     const access=process.env.WHATSAPP_ACCESS_TOKEN,phoneId=(await db.business.findUnique({where:{id:campaign.businessId},select:{whatsappPhoneNumberId:true}}))?.whatsappPhoneNumberId;
     const template=await db.whatsAppMessageTemplate.findFirst({where:{businessId:campaign.businessId,name:variant?.templateName??campaign.templateName??"",language:variant?.templateLanguage??campaign.templateLanguage??"",enabled:true,metaStatus:"APPROVED"},select:{name:true,language:true,components:true}});
     if(!access||!phoneId||!template)throw new Error("WhatsApp credentials, connected phone number, or approved template are missing.");
     response=await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_API_VERSION||"v21.0"}/${phoneId}/messages`,{method:"POST",headers:{Authorization:`Bearer ${access}`,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:recipient.customer.phone!.replace(/\\D/g,""),type:"template",template:{name:template.name,language:{code:template.language},components:template.components}})});
    }else{
     const apiKey=process.env.RESEND_API_KEY,from=process.env.CAMPAIGN_EMAIL_FROM;
     if(!apiKey||!from)throw new Error("Email delivery requires RESEND_API_KEY and CAMPAIGN_EMAIL_FROM.");
     const origin=process.env.NEXT_PUBLIC_APP_URL;
     if(!origin)throw new Error("NEXT_PUBLIC_APP_URL is required for unsubscribe links.");
     const unsubscribe=`${origin.replace(/\\/$/,"")}/api/customer-campaigns/unsubscribe?token=${unsubscribeToken}`;
     const cta=live.clickUrl?`<p><a href="${origin.replace(/\\/$/,"")}/api/customer-campaigns/click?token=${clickToken}">Learn more</a></p>`:"";
     const html=`<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${esc(variant?.messageBody??live.messageBody)}</div>${cta}<hr/><p style="font-size:12px;color:#777">You received this marketing email because you opted in. <a href="${unsubscribe}">Unsubscribe</a></p>`;
     response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${apiKey}`,"Content-Type":"application/json"},body:JSON.stringify({from,to:[recipient.customer.email!],subject:variant?.emailSubject??campaign.name,html,headers:{"List-Unsubscribe":`<${unsubscribe}>`,"List-Unsubscribe-Post":"List-Unsubscribe=One-Click"}})});
    }
    const data=await response.json();
    if(!response.ok)throw new Error(String(data?.message??data?.error??"Provider rejected campaign delivery").slice(0,450));
    const providerId=campaign.channel==="WHATSAPP"?data?.messages?.[0]?.id:data?.id;
    if(typeof providerId!=="string")throw new Error("Provider acceptance could not be confirmed by a message ID; manual reconciliation required.");
    await db.customerCampaignDelivery.update({where:{id:delivery.id},data:{status:"SENT",providerMessageId:providerId,sentAt:new Date()}});
    if(holdout?.arm==="TREATMENT")await db.marketingIncrementalityAssignment.updateMany({where:{id:holdout.id,exposedAt:null},data:{exposedAt:new Date()}});
    if(assignment?.arm==="TREATMENT")await db.marketingIncrementalityAssignment.updateMany({where:{id:assignment.id,exposedAt:null},data:{exposedAt:new Date()}});
    results.push({recipientId:recipient.id,status:"SENT"});
   }catch(e){
    const message=e instanceof Error?e.message:"Delivery outcome unknown; reconcile with provider before retrying.";
    await db.customerCampaignDelivery.update({where:{id:delivery.id},data:{status:"FAILED",failedAt:new Date(),errorMessage:message.slice(0,500)}});
    results.push({recipientId:recipient.id,status:"FAILED"});
   }
  }
 }
 return NextResponse.json({processed:results.length,results});
}
