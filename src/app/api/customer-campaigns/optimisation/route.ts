import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/auth";
import {canManageSalesTargets} from "@/lib/rbac";
export const runtime="nodejs";
const variantSchema=z.object({name:z.string().trim().min(1).max(60),messageBody:z.string().trim().min(2).max(4000),emailSubject:z.string().trim().max(180).optional(),templateName:z.string().trim().max(200).optional(),templateLanguage:z.string().trim().max(20).optional(),allocationWeight:z.number().int().min(1).max(100).default(1)});
const createSchema=z.object({action:z.literal("create_experiment"),campaignId:z.string().min(1),name:z.string().trim().min(2).max(160),minimumSamplePerVariant:z.number().int().min(10).max(500).default(30),variants:z.array(variantSchema).min(2).max(4)});
const scoreSchema=z.object({action:z.literal("score_audience"),channel:z.enum(["WHATSAPP","EMAIL"]),segmentKey:z.enum(["ALL_CONSENTED","RECENT_BUYERS","DORMANT_90_DAYS","BIRTHDAY_THIS_MONTH","ANNIVERSARY_THIS_MONTH"])});
function stableBucket(experimentId:string,recipientId:string,total:number){const n=Number.parseInt(createHash("sha256").update(experimentId+":"+recipientId).digest("hex").slice(0,12),16);return n%total;}
function segmentMatch(c:any,key:string,now:Date){const last=c.sales[0]?.createdAt?new Date(c.sales[0].createdAt):null;const birthday=c.birthday?new Date(c.birthday):null;const anniversary=c.anniversary?new Date(c.anniversary):null;return key==="ALL_CONSENTED"||(key==="RECENT_BUYERS"&&!!last&&now.getTime()-last.getTime()<=90*86400000)||(key==="DORMANT_90_DAYS"&&(!last||now.getTime()-last.getTime()>90*86400000))||(key==="BIRTHDAY_THIS_MONTH"&&!!birthday&&birthday.getMonth()===now.getMonth())||(key==="ANNIVERSARY_THIS_MONTH"&&!!anniversary&&anniversary.getMonth()===now.getMonth());}
function zScore(a:number,na:number,b:number,nb:number){if(!na||!nb)return 0;const p=(a+b)/(na+nb),se=Math.sqrt(p*(1-p)*(1/na+1/nb));return se?Math.abs(a/na-b/nb)/se:0;}
export async function GET(){try{
 const s=await requireSession();if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Campaign optimisation access is manager-only."},{status:403});
 const experiments=await db.customerCampaignExperiment.findMany({where:{businessId:s.businessId},include:{campaign:{select:{id:true,name:true,channel:true,status:true,segmentKey:true}},variants:{include:{assignments:{include:{recipient:{include:{deliveries:true,conversions:true}}}}}}},orderBy:{createdAt:"desc"},take:50});
 const eligibleCampaigns=await db.customerCampaign.findMany({where:{businessId:s.businessId,status:{in:["DRAFT","READY_FOR_APPROVAL"]},experiment:null},select:{id:true,name:true,channel:true,status:true,recipients:{where:{status:"ELIGIBLE"},select:{id:true}}},orderBy:{createdAt:"desc"},take:100});\n return NextResponse.json({eligibleCampaigns:eligibleCampaigns.map(c=>({id:c.id,name:c.name,channel:c.channel,status:c.status,eligible:c.recipients.length})),experiments:experiments.map(e=>{const variants=e.variants.map(v=>{const assignments=v.assignments;const sent=assignments.filter(a=>a.recipient.deliveries.some(d=>["SENT","DELIVERED","READ","CLICKED"].includes(d.status))).length;const delivered=assignments.filter(a=>a.recipient.deliveries.some(d=>!!d.deliveredAt)).length;const clicked=assignments.filter(a=>a.recipient.deliveries.some(d=>!!d.clickedAt)).length;const converted=assignments.filter(a=>a.recipient.conversions.length>0).length;const attributedValue=assignments.flatMap(a=>a.recipient.conversions).reduce((n,c)=>n+c.revenueAmount,0);return {id:v.id,name:v.name,allocationWeight:v.allocationWeight,assigned:assignments.length,sent,delivered,clicked,converted,conversionRate:assignments.length?converted/assignments.length:0,attributedValue};});const ranked=[...variants].sort((a,b)=>b.conversionRate-a.conversionRate);const enough=ranked.length>=2&&ranked[0].assigned>=e.minimumSamplePerVariant&&ranked[1].assigned>=e.minimumSamplePerVariant;const z=enough?zScore(ranked[0].converted,ranked[0].assigned,ranked[1].converted,ranked[1].assigned):0;return {...e,variants:undefined,variantResults:variants,decision:{status:enough&&z>=1.96?"SIGNAL_DETECTED":"INSUFFICIENT_EVIDENCE",zScore:Number(z.toFixed(2)),minimumSamplePerVariant:e.minimumSamplePerVariant,confidenceThreshold:e.confidenceThreshold,candidateVariant:enough&&z>=1.96?ranked[0].name:null}};})});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});return NextResponse.json({error:"Unable to load campaign experiments."},{status:500});}}
export async function POST(req:Request){try{
 const s=await requireSession();if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Campaign optimisation actions require manager access."},{status:403});
 const raw=await req.json();
 if(raw?.action==="create_experiment"){
  const d=createSchema.parse(raw);const campaign=await db.customerCampaign.findFirst({where:{id:d.campaignId,businessId:s.businessId},include:{recipients:{where:{status:"ELIGIBLE"},select:{id:true,customerId:true}}}});
  if(!campaign)return NextResponse.json({error:"Campaign not found."},{status:404});
  if(!["DRAFT","READY_FOR_APPROVAL"].includes(campaign.status))return NextResponse.json({error:"Create an experiment before the campaign is approved or dispatched."},{status:409});
  if(campaign.channel==="WHATSAPP"){
   if(d.variants.some(v=>!v.templateName||!v.templateLanguage))return NextResponse.json({error:"Every WhatsApp variant must name an enabled Meta-approved template and language."},{status:400});
   for(const v of d.variants){const approved=await db.whatsAppMessageTemplate.findFirst({where:{businessId:s.businessId,name:v.templateName!,language:v.templateLanguage!,enabled:true,metaStatus:"APPROVED"}});if(!approved)return NextResponse.json({error:`Variant template "${v.templateName}" is not enabled and Meta-approved.`},{status:409});}
  }
  const existing=await db.customerCampaignExperiment.findUnique({where:{campaignId:campaign.id}});
  if(existing)return NextResponse.json({error:"This campaign already has an experiment."},{status:409});
  const total=d.variants.reduce((n,v)=>n+v.allocationWeight,0);
  const experiment=await db.customerCampaignExperiment.create({data:{businessId:s.businessId,campaignId:campaign.id,name:d.name,minimumSamplePerVariant:d.minimumSamplePerVariant,createdById:s.staffId,variants:{create:d.variants.map(v=>({name:v.name,messageBody:v.messageBody,emailSubject:v.emailSubject??null,templateName:v.templateName??null,templateLanguage:v.templateLanguage??null,allocationWeight:v.allocationWeight}))}},include:{variants:true}});
  const cumulative:number[]=[];let sum=0;for(const v of experiment.variants){sum+=v.allocationWeight;cumulative.push(sum);}
  const assignments=campaign.recipients.map(r=>{const bucket=stableBucket(experiment.id,r.id,total);const idx=cumulative.findIndex(n=>bucket<n);return {experimentId:experiment.id,variantId:experiment.variants[Math.max(0,idx)].id,recipientId:r.id,customerId:r.customerId};});
  if(assignments.length)await db.customerCampaignExperimentAssignment.createMany({data:assignments,skipDuplicates:true});
  return NextResponse.json({success:true,experimentId:experiment.id,assigned:assignments.length,variants:experiment.variants.map(v=>({id:v.id,name:v.name,weight:v.allocationWeight})),dispatch:"Existing campaign approval and dispatch controls remain required."},{status:201});
 }
 if(raw?.action==="score_audience"){
  const d=scoreSchema.parse(raw);const now=new Date(),since=new Date(now.getTime()-180*86400000);
  const customers=await db.customer.findMany({where:{businessId:s.businessId},select:{id:true,name:true,phone:true,email:true,birthday:true,anniversary:true,sales:{where:{businessId:s.businessId,createdAt:{gte:since}},select:{createdAt:true},orderBy:{createdAt:"desc"},take:20}},take:250});
  const scored:any[]=[];
  for(const c of customers){if(!segmentMatch(c,d.segmentKey,now))continue;const destination=d.channel==="WHATSAPP"?c.phone:c.email;if(!destination)continue;
   const consent=await db.customerConsentEvent.findFirst({where:{businessId:s.businessId,customerId:c.id,channel:d.channel,purpose:"MARKETING"},orderBy:[{capturedAt:"desc"},{createdAt:"desc"}]});if(consent?.status!=="GRANTED")continue;
   const last=c.sales[0]?.createdAt?new Date(c.sales[0].createdAt):null;const days=last?Math.floor((now.getTime()-last.getTime())/86400000):999;
   const recency=days<=30?40:days<=90?30:days<=180?15:0;const frequency=Math.min(20,c.sales.length*5);
   const pastConversions=await db.customerCampaignConversion.count({where:{businessId:s.businessId,customerId:c.id,attributedAt:{gte:since}}});
   const history=Math.min(20,pastConversions*10);const score=recency+frequency+history;
   scored.push({customerId:c.id,score,band:score>=60?"HIGH":score>=35?"MEDIUM":"LOW",signals:{daysSinceLastRecordedPurchase:days===999?null:days,purchasesLast180Days:c.sales.length,verifiedCampaignConversionsLast180Days:pastConversions}});
  }
  const bands={high:scored.filter(x=>x.band==="HIGH").length,medium:scored.filter(x=>x.band==="MEDIUM").length,low:scored.filter(x=>x.band==="LOW").length};
  return NextResponse.json({channel:d.channel,segmentKey:d.segmentKey,eligibleScored:scored.length,bands,scored,method:"Transparent heuristic (0–80): purchase recency 0–40, recorded purchase frequency 0–20, manager-verified campaign conversions 0–20. No sensitive attributes used.",limitations:"Not a trained or calibrated probability. Small samples and historic attribution bias may distort scores. Consent and destination were checked for this preview; dispatch must recheck consent again. Scores do not send or approve campaigns."});
 }
 return NextResponse.json({error:"Unsupported optimisation action."},{status:400});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid experiment or audience scoring details."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error("Campaign optimisation error",e);return NextResponse.json({error:"Unable to process campaign optimisation request."},{status:500});}}
