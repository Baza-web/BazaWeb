import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canAccessCreativeHub, canManageSalesTargets } from "@/lib/rbac";
import { generateYouTubeGrowthInsights } from "@/lib/ai";

const decideSchema=z.object({action:z.literal("decide"),recommendationId:z.string(),decision:z.enum(["APPROVED","REJECTED"]),note:z.string().max(1000).optional()});
const generateSchema=z.object({action:z.literal("generate_recommendations"),brandId:z.string()});
export async function GET(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const url=new URL(request.url),brandId=url.searchParams.get("brandId")||"";
  const brand=await db.brand.findFirst({where:{id:brandId,businessId:s.businessId,active:true},select:{id:true,name:true}});
  if(!brand)return NextResponse.json({error:"Select a valid brand."},{status:404});
  const since=new Date();since.setUTCDate(since.getUTCDate()-35);
  const [snapshots,recommendations,account]=await Promise.all([
   db.youTubeAnalyticsSnapshot.findMany({where:{businessId:s.businessId,brandId,day:{gte:since}},orderBy:{day:"asc"},take:2500}),
   db.youTubeGrowthRecommendation.findMany({where:{businessId:s.businessId,brandId},orderBy:{createdAt:"desc"},take:50}),
   db.brandSocialAccount.findUnique({where:{brandId_platform:{brandId,platform:"YOUTUBE"}},select:{externalAccountId:true,lastError:true,connectedAt:true}})
  ]);
  return NextResponse.json({brand,snapshots,recommendations,account,canManage:canManageSalesTargets(s.roles)});
 }catch{return NextResponse.json({error:"Unable to load YouTube growth intelligence."},{status:500});}
}
export async function POST(request:Request){
 try{
  const s=await requireSession();if(!canAccessCreativeHub(s.roles))return NextResponse.json({error:"Creative Hub access required."},{status:403});
  const raw=await request.json();
  if(raw?.action==="generate_recommendations"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required to generate recommendations."},{status:403});
   const d=generateSchema.parse(raw);
   const brand=await db.brand.findFirst({where:{id:d.brandId,businessId:s.businessId,active:true},select:{id:true,name:true}});
   if(!brand)return NextResponse.json({error:"Select a valid brand."},{status:404});
   const since=new Date();since.setUTCDate(since.getUTCDate()-35);
   const rows=await db.youTubeAnalyticsSnapshot.findMany({where:{businessId:s.businessId,brandId:brand.id,day:{gte:since}},orderBy:{day:"desc"},take:1200});
   const channel=rows.filter(x=>x.videoId==="__CHANNEL__");
   const videos=rows.filter(x=>x.videoId!=="__CHANNEL__");
   if(!channel.length&&!videos.length)return NextResponse.json({error:"No analytics data yet. Run the YouTube analytics sync first."},{status:409});
   const byVideo=new Map<string,any>();
   for(const row of videos){const current=byVideo.get(row.videoId)||{videoId:row.videoId,views:0,watchMinutes:0,avgViewPct:0,avgDuration:0,subscribersGained:0,subscribersLost:0,likes:0,comments:0,shares:0,days:0,retention:row.retention,impressions:row.impressions};const m=row.metrics as any;current.views+=Number(m.views||0);current.watchMinutes+=Number(m.estimatedMinutesWatched||0);current.avgViewPct+=Number(m.averageViewPercentage||0);current.avgDuration+=Number(m.averageViewDuration||0);current.subscribersGained+=Number(m.subscribersGained||0);current.subscribersLost+=Number(m.subscribersLost||0);current.likes+=Number(m.likes||0);current.comments+=Number(m.comments||0);current.shares+=Number(m.shares||0);current.days++;if(row.retention)current.retention=row.retention;if(row.impressions)current.impressions=row.impressions;byVideo.set(row.videoId,current);}
   const videoSummary=[...byVideo.values()].map(v=>({...v,averageViewPercentage:v.days?v.avgViewPct/v.days:0,averageViewDuration:v.days?v.avgDuration/v.days:0,avgViewPct:undefined,avgDuration:undefined,days:undefined})).sort((a,b)=>b.views-a.views).slice(0,30);
   const channelSummary=channel.map(x=>({day:x.day,metrics:x.metrics}));
   const existingPending=await db.youTubeGrowthRecommendation.count({where:{businessId:s.businessId,brandId:brand.id,status:"PENDING",createdAt:{gte:new Date(Date.now()-7*24*60*60*1000)}}});
   if(existingPending>0)return NextResponse.json({error:"This brand already has pending YouTube recommendations from the last seven days. Review them before generating another batch."},{status:409});
   const generated=await generateYouTubeGrowthInsights(JSON.stringify({brand:brand.name,period:"last 35 days (API data available through yesterday)",channelDaily:channelSummary,topVideos:videoSummary}));
   if(!generated.length)return NextResponse.json({error:"AI could not produce grounded recommendations. Check AI provider configuration and analytics sample."},{status:502});
   const created=await db.youTubeGrowthRecommendation.createMany({data:generated.map(x=>({businessId:s.businessId,brandId:brand.id,category:x.category,title:x.title,rationale:x.rationale,suggestedAction:x.suggestedAction,evidence:{periodDays:35,channelDays:channel.length,videoCount:videos.length,topVideos:videoSummary.slice(0,5).map(v=>({videoId:v.videoId,views:v.views,averageViewPercentage:v.averageViewPercentage,averageViewDuration:v.averageViewDuration,impressions:v.impressions,retention:v.retention}))},priority:x.priority,status:"PENDING"}))});
   return NextResponse.json({success:true,created:created.count});
  }
  if(raw?.action==="decide"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager permission required."},{status:403});
   const d=decideSchema.parse(raw),recommendation=await db.youTubeGrowthRecommendation.findFirst({where:{id:d.recommendationId,businessId:s.businessId}});
   if(!recommendation)return NextResponse.json({error:"Recommendation not found."},{status:404});
   if(recommendation.status!=="PENDING")return NextResponse.json({error:"This recommendation has already been decided."},{status:409});
   const updated=await db.youTubeGrowthRecommendation.update({where:{id:recommendation.id},data:{status:d.decision,decidedAt:new Date(),decidedById:s.staffId,decisionNote:d.note||null}});
   return NextResponse.json({success:true,recommendation:updated});
  }
  return NextResponse.json({error:"Unsupported action."},{status:400});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid request.",details:e.issues},{status:400});return NextResponse.json({error:"Unable to process YouTube growth request."},{status:500});}
}
