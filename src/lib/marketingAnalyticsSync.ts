import "server-only";
import {db} from "@/lib/db";
import {getBrandAccount} from "@/lib/brandSocialAccounts";
import {syncYouTubeBrandAnalytics} from "@/lib/youtubeAnalytics";

const GRAPH="https://graph.facebook.com/v21.0";
async function graph(path:string,token:string){const url=new URL(GRAPH+"/"+path);url.searchParams.set("access_token",token);const res=await fetch(url,{cache:"no-store"});const data:any=await res.json().catch(()=>({}));if(!res.ok||data.error)throw new Error(data.error?.message||"Meta insights request failed.");return data;}
function metricValue(rows:any[],name:string){const x=rows.find((r:any)=>r.name===name);return Number(x?.values?.[0]?.value??x?.value??0)||0;}
export async function syncBrandMarketingAnalytics(brandId:string,businessId:string){
 const brand=await db.brand.findFirst({where:{id:brandId,businessId},select:{id:true,name:true}});if(!brand)throw new Error("Brand not found.");
 const results:any[]=[];
 for(const platform of ["INSTAGRAM","FACEBOOK"] as const){
  const account=await db.brandSocialAccount.findUnique({where:{brandId_platform:{brandId,platform}}});if(!account)continue;
  const connection=await db.marketingPlatformConnection.upsert({where:{businessId_provider_externalAccountId:{businessId,provider:platform,externalAccountId:account.externalAccountId}},create:{businessId,provider:platform,externalAccountId:account.externalAccountId,accountLabel:brand.name,encryptedCredential:account.accessTokenEncrypted,connectedById:account.connectedByEmail},update:{encryptedCredential:account.accessTokenEncrypted,status:"CONNECTED"}});
  const run=await db.marketingPlatformSyncRun.create({data:{businessId,connectionId:connection.id,provider:platform,status:"RUNNING"}});
  let imported=0,duplicates=0;
  try{
   const token=(await getBrandAccount(brandId,platform))?.accessToken;if(!token)throw new Error(platform+" account is not connected.");
   const posts=await db.socialPost.findMany({where:{businessId,brandId,platform:platform as any,postedAt:{not:null}},orderBy:{postedAt:"desc"},take:100});
   for(const post of posts){
    const externalId=platform==="INSTAGRAM"?post.instagramMediaId:post.facebookPostId;if(!externalId)continue;
    let metrics:any[]=[];
    if(platform==="INSTAGRAM"){
      try{const data=await graph(encodeURIComponent(externalId)+"/insights?metric=reach,saved,shares,total_interactions,views",token);metrics=data.data||[];}
      catch{const data=await graph(encodeURIComponent(externalId)+"/insights?metric=reach,saved,shares,likes,comments",token);metrics=data.data||[];}
    }else{
      const data=await graph(encodeURIComponent(externalId)+"/insights?metric=post_impressions,post_clicks,post_engaged_users",token);metrics=data.data||[];
    }
    const impressions=platform==="FACEBOOK"?metricValue(metrics,"post_impressions"):metricValue(metrics,"views");
    const reach=metricValue(metrics,"reach")||metricValue(metrics,"post_impressions_unique");
    const engagements=metricValue(metrics,"total_interactions")||metricValue(metrics,"post_engaged_users");
    const clicks=metricValue(metrics,"post_clicks");
    const observedAt=post.postedAt||new Date();
    const externalReference=externalId+":"+observedAt.toISOString().slice(0,10);
    const importedRow=await db.marketingDataImport.createMany({data:[{businessId,source:platform,metricType:"CONTENT_PERFORMANCE",externalReference,channel:platform,campaignName:post.title,metricDate:observedAt,amount:0,quantity:impressions,currency:"LKR",payloadHash:[impressions,reach,engagements,clicks].join(":")}],skipDuplicates:true});
    if(!importedRow.count){duplicates++;continue;}
    await db.marketingContentPerformanceSnapshot.create({data:{businessId,postId:post.id,platform:platform as any,source:platform,observedAt,impressions,reach,engagements,clicks,conversions:0,attributedRevenue:0,currency:null,evidenceNote:"Synced from Meta Graph API. Revenue and conversions are not provided by this content insights endpoint.",recordedById:account.connectedByEmail}});
    imported++;
   }
   await db.marketingPlatformSyncRun.update({where:{id:run.id},data:{status:"SUCCEEDED",recordsImported:imported,duplicates,finishedAt:new Date()}});
   await db.marketingPlatformConnection.update({where:{id:connection.id},data:{status:"CONNECTED",lastSyncAt:new Date(),lastError:null}});
   await db.brandSocialAccount.update({where:{id:account.id},data:{lastError:null}});
   results.push({provider:platform,imported,duplicates});
  }catch(e){const message=e instanceof Error?e.message:"Unknown sync error";await db.marketingPlatformSyncRun.update({where:{id:run.id},data:{status:"FAILED",errorMessage:message,finishedAt:new Date()}});await db.marketingPlatformConnection.update({where:{id:connection.id},data:{status:"ERROR",lastError:message}});await db.brandSocialAccount.update({where:{id:account.id},data:{lastError:message}});results.push({provider:platform,error:message});}
 }
 const yt=await db.brandSocialAccount.findUnique({where:{brandId_platform:{brandId,platform:"YOUTUBE"}}});
 if(yt){const connection=await db.marketingPlatformConnection.upsert({where:{businessId_provider_externalAccountId:{businessId,provider:"YOUTUBE",externalAccountId:yt.externalAccountId}},create:{businessId,provider:"YOUTUBE",externalAccountId:yt.externalAccountId,accountLabel:brand.name,encryptedCredential:yt.accessTokenEncrypted,connectedById:yt.connectedByEmail},update:{encryptedCredential:yt.accessTokenEncrypted,status:"CONNECTED"}});const run=await db.marketingPlatformSyncRun.create({data:{businessId,connectionId:connection.id,provider:"YOUTUBE",status:"RUNNING"}});try{const stats=await syncYouTubeBrandAnalytics(brandId,businessId);await db.marketingPlatformSyncRun.update({where:{id:run.id},data:{status:"SUCCEEDED",recordsImported:stats.channelRows+stats.videoRows+stats.impressionRows,finishedAt:new Date()}});await db.marketingPlatformConnection.update({where:{id:connection.id},data:{status:"CONNECTED",lastSyncAt:new Date(),lastError:null}});results.push({provider:"YOUTUBE",...stats});}catch(e){const message=e instanceof Error?e.message:"YouTube sync failed";await db.marketingPlatformSyncRun.update({where:{id:run.id},data:{status:"FAILED",errorMessage:message,finishedAt:new Date()}});await db.marketingPlatformConnection.update({where:{id:connection.id},data:{status:"ERROR",lastError:message}});results.push({provider:"YOUTUBE",error:message});}}
 return {brandId,results};
}
