import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/auth";
import {canAccessCreativeHub,canManageSalesTargets} from "@/lib/rbac";
import {generateYouTubeExperimentIdeas} from "@/lib/ai";

const createSchema=z.object({action:z.literal("create_experiment"),brandId:z.string(),name:z.string().trim().min(3).max(120),hypothesis:z.string().trim().min(10).max(1200),experimentType:z.enum(["TITLE","THUMBNAIL","HOOK","FORMAT","SHORTS_VS_LONGFORM","CTA"]),primaryMetric:z.enum(["VIEWS","WATCH_TIME","AVERAGE_VIEW_PERCENTAGE","CTR","SUBSCRIBER_GROWTH","LINK_CLICKS"]),minimumDays:z.number().int().min(3).max(60).default(7),variants:z.array(z.object({label:z.string().trim().min(1).max(60),videoId:z.string().max(40).optional(),title:z.string().max(160).optional(),thumbnailUrl:z.string().url().optional(),destinationUrl:z.string().url().optional()})).min(2).max(4)});
const decideSchema=z.object({action:z.enum(["start_experiment","complete_experiment"]),experimentId:z.string()});
const attributionSchema=z.object({action:z.literal("record_attribution"),experimentId:z.string(),variantId:z.string(),transactionType:z.enum(["SALE","ORDER"]),transactionId:z.string(),evidenceNote:z.string().trim().min(8).max(500)});

export async function GET(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const brandId=new URL(request.url).searchParams.get("brandId")||"";
  const brand=await db.brand.findFirst({where:{id:brandId,businessId:s.businessId,active:true},select:{id:true,name:true}});
  if(!brand)return NextResponse.json({error:"Brand not found."},{status:404});
  const experiments=await db.youTubeContentExperiment.findMany({where:{businessId:s.businessId,brandId},include:{variants:{include:{attributions:true}},attributions:true},orderBy:{createdAt:"desc"},take:50});
  const snapshots=await db.youTubeAnalyticsSnapshot.findMany({where:{businessId:s.businessId,brandId,videoId:{not:"__CHANNEL__"}},orderBy:{day:"desc"},take:500});
  const latest=new Map<string,any>();for(const row of snapshots){if(!latest.has(row.videoId))latest.set(row.videoId,row);}
  const videoMetrics=[...latest.values()].map(row=>({videoId:row.videoId,metrics:row.metrics,impressions:row.impressions,retention:row.retention,day:row.day}));
  const metricByVideo=new Map(videoMetrics.map((x:any)=>[x.videoId,x]));
  const enriched=experiments.map(experiment=>({...experiment,variants:experiment.variants.map(variant=>({...variant,performance:variant.videoId?metricByVideo.get(variant.videoId)||null:null}))}));
  return NextResponse.json({experiments:enriched,videoMetrics,currency:(process.env.CURRENCY||"LKR").toUpperCase(),canManage:canManageSalesTargets(s.roles)});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});return NextResponse.json({error:"Unable to load content experiments."},{status:500});}
}
export async function POST(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const raw=await request.json();
  if(raw?.action==="generate_ai_ideas"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=z.object({action:z.literal("generate_ai_ideas"),brandId:z.string()}).parse(raw);
   const brand=await db.brand.findFirst({where:{id:d.brandId,businessId:s.businessId,active:true},select:{id:true,name:true}});
   if(!brand)return NextResponse.json({error:"Brand not found."},{status:404});
   const since=new Date();since.setUTCDate(since.getUTCDate()-35);
   const snapshots=await db.youTubeAnalyticsSnapshot.findMany({where:{businessId:s.businessId,brandId:brand.id,day:{gte:since}},orderBy:{day:"desc"},take:700});
   if(!snapshots.length)return NextResponse.json({error:"Sync YouTube analytics before generating experiment ideas."},{status:409});
   const recentExperiments=await db.youTubeContentExperiment.findMany({where:{businessId:s.businessId,brandId:brand.id,createdAt:{gte:new Date(Date.now()-45*86400000)}},select:{name:true,hypothesis:true,status:true},take:30});
   const byVideo=new Map<string,any>();for(const row of snapshots){if(row.videoId==="__CHANNEL__"||byVideo.has(row.videoId))continue;const m=row.metrics as any;byVideo.set(row.videoId,{videoId:row.videoId,title:m.videoDetails?.title||row.videoId,views:m.views,watchMinutes:m.estimatedMinutesWatched,averageViewPercentage:m.averageViewPercentage,impressions:row.impressions,retention:row.retention});}
   const ideas=await generateYouTubeExperimentIdeas(JSON.stringify({brand:brand.name,period:"latest available rolling analytics; channel reports through yesterday",topVideos:[...byVideo.values()].slice(0,25),recentExperiments}));
   if(!ideas.length)return NextResponse.json({error:"AI did not find enough evidence to propose a new experiment. Gather more analytics or review existing tests."},{status:422});
   const created=[];
   for(const idea of ideas){const exp=await db.youTubeContentExperiment.create({data:{businessId:s.businessId,brandId:brand.id,name:idea.name,hypothesis:idea.hypothesis,experimentType:idea.experimentType,primaryMetric:idea.primaryMetric,status:"DRAFT",minimumDays:7,createdById:s.staffId,variants:{create:idea.variants.map(v=>({businessId:s.businessId,brandId:brand.id,label:v.label,title:v.title,trackingCode:randomUUID().replace(/-/g,"")}))}},include:{variants:true}});created.push(exp);}
   return NextResponse.json({success:true,experiments:created,created:created.length},{status:201});
  }
  if(raw?.action==="create_experiment"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=createSchema.parse(raw),brand=await db.brand.findFirst({where:{id:d.brandId,businessId:s.businessId,active:true},select:{id:true}});
   if(!brand)return NextResponse.json({error:"Brand not found."},{status:404});
   for(const v of d.variants)if(v.destinationUrl&&new URL(v.destinationUrl).protocol!=="https:")return NextResponse.json({error:"Variant destinations must use HTTPS."},{status:400});
   const experiment=await db.youTubeContentExperiment.create({data:{businessId:s.businessId,brandId:brand.id,name:d.name,hypothesis:d.hypothesis,experimentType:d.experimentType,primaryMetric:d.primaryMetric,minimumDays:d.minimumDays,status:"DRAFT",createdById:s.staffId,variants:{create:d.variants.map(v=>({businessId:s.businessId,brandId:brand.id,label:v.label,videoId:v.videoId||null,title:v.title||null,thumbnailUrl:v.thumbnailUrl||null,destinationUrl:v.destinationUrl||null,trackingCode:randomUUID().replace(/-/g,"")}))}},include:{variants:true}});
   return NextResponse.json({success:true,experiment},{status:201});
  }
  if(raw?.action==="start_experiment"||raw?.action==="complete_experiment"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=decideSchema.parse(raw),experiment=await db.youTubeContentExperiment.findFirst({where:{id:d.experimentId,businessId:s.businessId}});
   if(!experiment)return NextResponse.json({error:"Experiment not found."},{status:404});
   if(d.action==="start_experiment"){
    if(experiment.status!=="DRAFT")return NextResponse.json({error:"Only draft experiments can start."},{status:409});
    const count=await db.youTubeContentExperimentVariant.count({where:{experimentId:experiment.id,businessId:s.businessId}});
    if(count<2)return NextResponse.json({error:"At least two variants are required."},{status:409});
    const updated=await db.youTubeContentExperiment.update({where:{id:experiment.id},data:{status:"RUNNING",startedAt:new Date()}});
    return NextResponse.json({success:true,experiment:updated});
   }
   if(experiment.status!=="RUNNING")return NextResponse.json({error:"Only running experiments can be completed."},{status:409});
   const updated=await db.youTubeContentExperiment.update({where:{id:experiment.id},data:{status:"COMPLETED",endedAt:new Date()}});
   return NextResponse.json({success:true,experiment:updated});
  }
  if(raw?.action==="update_variant"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=z.object({action:z.literal("update_variant"),variantId:z.string(),videoId:z.string().max(40).optional(),title:z.string().max(160).optional(),thumbnailUrl:z.string().url().optional(),destinationUrl:z.string().url().optional()}).parse(raw);
   if(d.destinationUrl&&new URL(d.destinationUrl).protocol!=="https:")return NextResponse.json({error:"Destination URL must use HTTPS."},{status:400});
   const variant=await db.youTubeContentExperimentVariant.findFirst({where:{id:d.variantId,businessId:s.businessId},include:{experiment:true}});
   if(!variant)return NextResponse.json({error:"Variant not found."},{status:404});
   if(variant.experiment.status!=="DRAFT")return NextResponse.json({error:"Variant details can only be edited while the experiment is a draft."},{status:409});
   const updated=await db.youTubeContentExperimentVariant.update({where:{id:variant.id},data:{videoId:d.videoId||null,title:d.title||null,thumbnailUrl:d.thumbnailUrl||null,destinationUrl:d.destinationUrl||null}});
   return NextResponse.json({success:true,variant:updated});
  }
  if(raw?.action==="record_attribution"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required to attribute revenue."},{status:403});
   const d=attributionSchema.parse(raw),variant=await db.youTubeContentExperimentVariant.findFirst({where:{id:d.variantId,businessId:s.businessId,experimentId:d.experimentId},include:{experiment:true}});
   if(!variant)return NextResponse.json({error:"Experiment variant not found."},{status:404});
   if(variant.experiment.status==="DRAFT")return NextResponse.json({error:"Start the experiment before attributing revenue."},{status:409});
   const currency=(process.env.CURRENCY||"LKR").toUpperCase();let saleId:string|null=null,orderId:string|null=null,revenueAmount=0;
   if(d.transactionType==="SALE"){
    const sale=await db.sale.findFirst({where:{id:d.transactionId,businessId:s.businessId,brandId:variant.brandId},select:{id:true,total:true}});
    if(!sale)return NextResponse.json({error:"POS sale not found for this business and brand."},{status:404});
    saleId=sale.id;revenueAmount=sale.total;
   }else{
    const order=await db.order.findFirst({where:{id:d.transactionId,businessId:s.businessId,brandId:variant.brandId},select:{id:true,orderValue:true,relatedSaleId:true}});
    if(!order)return NextResponse.json({error:"Order not found for this business and brand."},{status:404});
    if(order.relatedSaleId)return NextResponse.json({error:"This order is linked to a POS sale. Attribute the sale instead to prevent duplicate revenue."},{status:409});
    if(!order.orderValue||order.orderValue<=0)return NextResponse.json({error:"Order has no recorded value."},{status:409});
    orderId=order.id;revenueAmount=order.orderValue;
   }
   try{
    const attribution=await db.youTubeContentExperimentAttribution.create({data:{businessId:s.businessId,brandId:variant.brandId,experimentId:variant.experimentId,variantId:variant.id,saleId,orderId,revenueAmount,currency,attributionBasis:"STAFF_VERIFIED_CONTENT_RESPONSE",evidenceNote:d.evidenceNote,recordedById:s.staffId}});
    return NextResponse.json({success:true,attribution},{status:201});
   }catch{return NextResponse.json({error:"This ERP transaction may already have an attribution record."},{status:409});}
  }
  return NextResponse.json({error:"Unsupported action."},{status:400});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid experiment request.",details:e.issues},{status:400});return NextResponse.json({error:"Unable to process experiment request."},{status:500});}
}
