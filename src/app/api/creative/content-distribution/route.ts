import {NextResponse} from "next/server";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/auth";
import {canAccessCreativeHub,canManageSalesTargets} from "@/lib/rbac";
import {adaptContentForPlatforms,analyseCrossPlatformPerformance} from "@/lib/ai";

const platform=z.enum(["INSTAGRAM","FACEBOOK","PINTEREST","TELEGRAM","BLUESKY","TIKTOK","WHATSAPP_STATUS","GOOGLE_BUSINESS","YOUTUBE"]);
const createSchema=z.object({action:z.literal("create_plan"),sourcePostId:z.string(),name:z.string().trim().min(3).max(120),objective:z.string().trim().min(5).max(600),platforms:z.array(platform).min(1).max(9)});
const performanceSchema=z.object({action:z.literal("record_performance"),socialPostId:z.string(),observedAt:z.string().datetime(),impressions:z.number().int().min(0).default(0),reach:z.number().int().min(0).default(0),engagements:z.number().int().min(0).default(0),clicks:z.number().int().min(0).default(0),conversions:z.number().int().min(0).default(0),attributedRevenue:z.number().min(0).default(0),grossProfit:z.number().optional(),currency:z.string().regex(/^[A-Z]{3}$/).optional(),evidenceNote:z.string().trim().min(4).max(500)});
export async function GET(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const brandId=new URL(request.url).searchParams.get("brandId")||"";
  const brand=await db.brand.findFirst({where:{id:brandId,businessId:s.businessId,active:true},select:{id:true,name:true}});if(!brand)return NextResponse.json({error:"Brand not found."},{status:404});
  const [plans,snapshots,recommendations,posts]=await Promise.all([
   db.contentDistributionPlan.findMany({where:{businessId:s.businessId,brandId},include:{variants:{include:{socialPost:{select:{id:true,status:true,scheduledAt:true,postedAt:true,publishedToInstagramAt:true,publishedToFacebookAt:true,publishedToPinterestAt:true,publishedToTelegramAt:true,publishedToBlueskyAt:true}}}}},orderBy:{createdAt:"desc"},take:50}),
   db.marketingContentPerformanceSnapshot.findMany({where:{businessId:s.businessId,post:{brandId}},include:{post:{select:{id:true,title:true,platform:true,brandId:true}}},orderBy:{observedAt:"desc"},take:1000}),
   db.marketingContentRecommendation.findMany({where:{businessId:s.businessId,brandId},orderBy:{createdAt:"desc"},take:30}),
   db.socialPost.findMany({where:{businessId:s.businessId,brandId},select:{id:true,title:true,platform:true,status:true,postedAt:true},orderBy:{createdAt:"desc"},take:100})
  ]);
  return NextResponse.json({brand,plans,snapshots,recommendations,posts,canManage:canManageSalesTargets(s.roles)});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});return NextResponse.json({error:"Unable to load cross-platform content workspace."},{status:500});}
}
export async function POST(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const raw=await request.json();
  if(raw?.action==="create_plan"){
   const d=createSchema.parse(raw),source=await db.socialPost.findFirst({where:{id:d.sourcePostId,businessId:s.businessId},include:{brand:true}});
   if(!source)return NextResponse.json({error:"Source post not found for this business."},{status:404});
   const adaptations=await adaptContentForPlatforms(JSON.stringify({brand:source.brand.name,voiceTone:source.brand.voiceTone,voiceAudience:source.brand.voiceAudience,voiceGuidelines:source.brand.voiceGuidelines,voiceExamples:source.brand.voiceExamples,contentPillars:source.brand.contentPillars,source:{title:source.title,caption:source.caption,notes:source.notes,images:source.images},objective:d.objective}),d.platforms);
   if(!adaptations.length)return NextResponse.json({error:"AI could not create platform adaptations. Check AI provider configuration and try again."},{status:502});
   const plan=await db.contentDistributionPlan.create({data:{businessId:s.businessId,brandId:source.brandId,sourcePostId:source.id,name:d.name,objective:d.objective,status:"DRAFT",createdById:s.staffId,variants:{create:adaptations.map(v=>({businessId:s.businessId,brandId:source.brandId,platform:v.platform,title:v.title,caption:v.caption,hashtags:v.hashtags,callToAction:v.callToAction,formatNotes:v.formatNotes}))}},include:{variants:true}});
   return NextResponse.json({success:true,plan},{status:201});
  }
  if(raw?.action==="create_social_post"){
   const d=z.object({action:z.literal("create_social_post"),variantId:z.string()}).parse(raw);
   const variant=await db.contentDistributionVariant.findFirst({where:{id:d.variantId,businessId:s.businessId},include:{plan:{include:{variants:true}},plan:{include:{}}}});
   if(!variant)return NextResponse.json({error:"Distribution variant not found."},{status:404});
   if(variant.socialPostId)return NextResponse.json({error:"A Social Post already exists for this variant."},{status:409});
   const source=await db.socialPost.findFirst({where:{id:variant.plan.sourcePostId,businessId:s.businessId}});
   if(!source)return NextResponse.json({error:"Source post not found."},{status:404});
   const post=await db.socialPost.create({data:{businessId:s.businessId,groupId:source.groupId,brandId:source.brandId,platform:variant.platform,title:variant.title,caption:variant.caption+(variant.hashtags.length?"\n\n"+variant.hashtags.map(h=>"#"+h).join(" "):""),notes:"Adapted from distribution plan "+variant.planId+". "+(variant.formatNotes||""),images:source.images,createdById:s.staffId,status:"DRAFTING",autoPublish:false}});
   await db.contentDistributionVariant.update({where:{id:variant.id},data:{socialPostId:post.id,status:"POST_DRAFT_CREATED"}});
   return NextResponse.json({success:true,post},{status:201});
  }
  if(raw?.action==="record_performance"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required to record performance and revenue."},{status:403});
   const d=performanceSchema.parse(raw),post=await db.socialPost.findFirst({where:{id:d.socialPostId,businessId:s.businessId},select:{id:true,platform:true,brandId:true}});
   if(!post)return NextResponse.json({error:"Social post not found."},{status:404});
   if(d.grossProfit!==undefined&&d.grossProfit>d.attributedRevenue)return NextResponse.json({error:"Gross profit cannot exceed attributed revenue."},{status:400});
   const snapshot=await db.marketingContentPerformanceSnapshot.create({data:{businessId:s.businessId,postId:post.id,platform:post.platform,source:"MANUAL",observedAt:new Date(d.observedAt),impressions:d.impressions,reach:d.reach,engagements:d.engagements,clicks:d.clicks,conversions:d.conversions,attributedRevenue:d.attributedRevenue,grossProfit:d.grossProfit??null,currency:d.currency||null,evidenceNote:d.evidenceNote,recordedById:s.staffId}});
   return NextResponse.json({success:true,snapshot},{status:201});
  }
  if(raw?.action==="generate_recommendations"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=z.object({action:z.literal("generate_recommendations"),brandId:z.string()}).parse(raw);
   const brand=await db.brand.findFirst({where:{id:d.brandId,businessId:s.businessId,active:true},select:{id:true,name:true}});if(!brand)return NextResponse.json({error:"Brand not found."},{status:404});
   const snapshots=await db.marketingContentPerformanceSnapshot.findMany({where:{businessId:s.businessId,post:{brandId:brand.id}},include:{post:{select:{title:true,platform:true}}},orderBy:{observedAt:"desc"},take:500});
   if(!snapshots.length)return NextResponse.json({error:"Record or sync performance data before generating recommendations."},{status:409});
   const ideas=await analyseCrossPlatformPerformance(JSON.stringify({brand:brand.name,snapshots:snapshots.map(x=>({platform:x.platform,title:x.post.title,observedAt:x.observedAt,impressions:x.impressions,reach:x.reach,engagements:x.engagements,clicks:x.clicks,conversions:x.conversions,attributedRevenue:x.attributedRevenue,grossProfit:x.grossProfit,currency:x.currency,source:x.source}))}));
   if(!ideas.length)return NextResponse.json({error:"AI did not find sufficient grounded evidence for recommendations."},{status:422});
   const created=await db.marketingContentRecommendation.createMany({data:ideas.map(x=>({businessId:s.businessId,brandId:brand.id,platform:x.platform as any,title:x.title,rationale:x.rationale,suggestedAction:x.suggestedAction,confidenceLabel:x.confidenceLabel,evidenceJson:{snapshotCount:snapshots.length,source:"recorded content performance"},status:"OPEN",createdById:s.staffId}))});
   return NextResponse.json({success:true,created:created.count});
  }
  if(raw?.action==="decide_recommendation"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=z.object({action:z.literal("decide_recommendation"),recommendationId:z.string(),decision:z.enum(["APPROVED","REJECTED"]),note:z.string().max(500).optional()}).parse(raw);
   const recommendation=await db.marketingContentRecommendation.findFirst({where:{id:d.recommendationId,businessId:s.businessId}});
   if(!recommendation)return NextResponse.json({error:"Recommendation not found."},{status:404});
   if(recommendation.status!=="OPEN")return NextResponse.json({error:"Recommendation already decided."},{status:409});
   const updated=await db.marketingContentRecommendation.update({where:{id:recommendation.id},data:{status:d.decision,decidedById:s.staffId,decidedAt:new Date(),decisionNote:d.note||null}});
   return NextResponse.json({success:true,recommendation:updated});
  }
  return NextResponse.json({error:"Unsupported action."},{status:400});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid request.",details:e.issues},{status:400});return NextResponse.json({error:"Unable to process content distribution request."},{status:500});}
}
