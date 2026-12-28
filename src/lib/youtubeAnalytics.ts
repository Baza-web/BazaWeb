import "server-only";
import { db } from "@/lib/db";
import { getYouTubeAccessToken } from "@/lib/youtube";

const BASE="https://youtubeanalytics.googleapis.com/v2/reports";
const dateOnly=(d:Date)=>d.toISOString().slice(0,10);
async function report(token:string,params:Record<string,string>){
  const url=new URL(BASE);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  const response=await fetch(url,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
  const data:any=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error?.message||`YouTube Analytics API failed (${response.status}).`);
  return data;
}
function records(data:any){
  const headers=(data.columnHeaders||[]).map((x:any)=>x.name);
  return (data.rows||[]).map((row:any)=>Object.fromEntries(headers.map((h:string,i:number)=>[h,row[i]])));
}
export async function syncYouTubeBrandAnalytics(brandId:string,businessId:string){
  const token=await getYouTubeAccessToken(brandId);if(!token)throw new Error("YouTube channel is not connected or needs reauthorization.");
  const end=new Date();end.setUTCDate(end.getUTCDate()-1);
  const start=new Date(end);start.setUTCDate(start.getUTCDate()-27);
  const common={ids:"channel==MINE",startDate:dateOnly(start),endDate:dateOnly(end)};
  const daily=await report(token,{...common,metrics:"views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,likes,comments,shares",dimensions:"day",sort:"day"});
  const videos=await report(token,{...common,metrics:"views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,likes,comments,shares",dimensions:"video",sort:"-views",maxResults:"200"});
  let channelRows=0,videoRows=0;
  for(const row of records(daily)){
    const day=new Date(`${row.day}T00:00:00.000Z`);
    const metrics={views:Number(row.views||0),estimatedMinutesWatched:Number(row.estimatedMinutesWatched||0),averageViewDuration:Number(row.averageViewDuration||0),averageViewPercentage:Number(row.averageViewPercentage||0),subscribersGained:Number(row.subscribersGained||0),subscribersLost:Number(row.subscribersLost||0),likes:Number(row.likes||0),comments:Number(row.comments||0),shares:Number(row.shares||0)};
    await db.youTubeAnalyticsSnapshot.upsert({where:{brandId_videoId_day:{brandId,videoId:"__CHANNEL__",day}},create:{businessId,brandId,videoId:"__CHANNEL__",day,metrics},update:{metrics,fetchedAt:new Date()}});
    channelRows++;
  }
  const videoRecords=records(videos);
  const videoIds=[...new Set(videoRecords.map((x:any)=>String(x.video)))];
  const videoDetails=new Map<string,any>();
  for(let offset=0;offset<videoIds.length;offset+=50){
    const ids=videoIds.slice(offset,offset+50);const details=await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${ids.map(id=>encodeURIComponent(String(id))).join(",")}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
    if(details.ok){const payload:any=await details.json();for(const item of payload.items||[])videoDetails.set(item.id,{title:item.snippet?.title||item.id,publishedAt:item.snippet?.publishedAt||null,thumbnailUrl:item.snippet?.thumbnails?.medium?.url||item.snippet?.thumbnails?.default?.url||null,duration:item.contentDetails?.duration||null,viewCount:Number(item.statistics?.viewCount||0)});}
  }
  for(const row of videoRecords){
    const day=new Date(`${common.endDate}T00:00:00.000Z`);
    const metrics={views:Number(row.views||0),estimatedMinutesWatched:Number(row.estimatedMinutesWatched||0),averageViewDuration:Number(row.averageViewDuration||0),averageViewPercentage:Number(row.averageViewPercentage||0),subscribersGained:Number(row.subscribersGained||0),subscribersLost:Number(row.subscribersLost||0),likes:Number(row.likes||0),comments:Number(row.comments||0),shares:Number(row.shares||0),videoDetails:videoDetails.get(String(row.video))||null};
    await db.youTubeAnalyticsSnapshot.upsert({where:{brandId_videoId_day:{brandId,videoId:String(row.video),day}},create:{businessId,brandId,videoId:String(row.video),day,metrics},update:{metrics,fetchedAt:new Date()}});
    videoRows++;
  }
  // Impressions and CTR are queried separately because YouTube applies distinct metric/dimension compatibility rules.
  let impressionRows=0;
  try{
    const data=await report(token,{...common,metrics:"impressions,impressionClickThroughRate",dimensions:"video",sort:"-impressions",maxResults:"200"});
    for(const row of records(data)){
      const day=new Date(`${common.endDate}T00:00:00.000Z`);
      const prior=await db.youTubeAnalyticsSnapshot.findUnique({where:{brandId_videoId_day:{brandId,videoId:String(row.video),day}},select:{id:true,metrics:true}});
      if(!prior)continue;
      await db.youTubeAnalyticsSnapshot.update({where:{id:prior.id},data:{impressions:{impressions:Number(row.impressions||0),impressionClickThroughRate:Number(row.impressionClickThroughRate||0)}}});
      impressionRows++;
    }
  }catch{/* Impression reports may be unavailable for a new channel or restricted date range. */}
  // Audience retention is sampled for up to ten most-viewed videos to control API quota.
  const topVideos: string[] = Array.from(new Set<string>(videoRecords.sort((a:any,b:any)=>Number(b.views||0)-Number(a.views||0)).map((x:any)=>String(x.video)))).slice(0,10);
  let retentionVideos=0;
  for(const videoId of topVideos){
    try{
      const data=await report(token,{...common,metrics:"audienceWatchRatio,relativeRetentionPerformance",dimensions:"elapsedVideoTimeRatio",filters:`video==${videoId}`,sort:"elapsedVideoTimeRatio"});
      const points=records(data).map((x:any)=>({elapsedVideoTimeRatio:Number(x.elapsedVideoTimeRatio),audienceWatchRatio:Number(x.audienceWatchRatio),relativeRetentionPerformance:Number(x.relativeRetentionPerformance||0)}));
      const latest=await db.youTubeAnalyticsSnapshot.findFirst({where:{brandId,videoId},orderBy:{day:"desc"},select:{id:true}});
      if(latest){await db.youTubeAnalyticsSnapshot.update({where:{id:latest.id},data:{retention:points}});retentionVideos++;}
    }catch{/* A video may not yet have enough eligible retention data. */}
  }
  await db.brandSocialAccount.updateMany({where:{brandId,platform:"YOUTUBE"},data:{lastError:null}});
  return {brandId,startDate:common.startDate,endDate:common.endDate,channelRows,videoRows,impressionRows,retentionVideos};
}
