import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readUploadedFile } from "@/lib/uploads";
import { uploadYouTubePrivateDraft, setYouTubeThumbnail, uploadYouTubeCaption } from "@/lib/youtube";

export const runtime="nodejs";
export const maxDuration=900;
export async function GET(request:Request){
  const secret=process.env.CRON_TOKEN;if(!secret)return NextResponse.json({error:"CRON_TOKEN is not configured."},{status:500});
  if(new URL(request.url).searchParams.get("token")!==secret)return NextResponse.json({error:"Forbidden"},{status:403});
  const staleBefore=new Date(Date.now()-60*60*1000);
  await db.videoRenderProject.updateMany({where:{status:"YOUTUBE_UPLOADING",updatedAt:{lt:staleBefore},youtubeVideoId:{not:null}},data:{status:"YOUTUBE_PRIVATE_DRAFT",renderError:"Landscape private draft uploaded; worker timed out before optional Shorts or caption completion."}});
  await db.videoRenderProject.updateMany({where:{status:"YOUTUBE_UPLOADING",updatedAt:{lt:staleBefore},youtubeVideoId:null},data:{status:"RENDERED",renderError:"YouTube upload worker timed out before a video was confirmed. Safe to retry."}});
  const project=await db.videoRenderProject.findFirst({where:{status:"RENDERED",sourcePlatform:"YOUTUBE",youtubeVideoId:null,renderedAssetUrl:{not:null}},include:{job:{select:{brandId:true,brand:{select:{name:true}}}}},orderBy:{renderedAt:"asc"}});
  if(!project)return NextResponse.json({message:"No rendered YouTube projects are waiting for private upload.",uploaded:0});
  const claim=await db.videoRenderProject.updateMany({where:{id:project.id,status:"RENDERED",youtubeVideoId:null},data:{status:"YOUTUBE_UPLOADING",renderError:null}});
  if(!claim.count)return NextResponse.json({message:"Project was claimed by another worker.",uploaded:0});
  let masterVideoId:string|null=null;
  try{
    if(!project.job.brandId)throw new Error("The production package is not linked to a brand.");
    const variants=Array.isArray(project.renderVariants)?project.renderVariants as any[]:[];
    const landscape=variants.find(v=>v.name==="youtube-landscape"&&typeof v.url==="string");
    const vertical=variants.find(v=>v.name==="vertical-short"&&typeof v.url==="string");
    const master=await readUploadedFile(landscape?.url||project.renderedAssetUrl!);if(!master)throw new Error("Rendered YouTube landscape MP4 could not be read from shared storage.");
    const plan=project.editPlan as any,metadata=plan.youtubeMetadata||{};
    const title=typeof metadata.title==="string"?metadata.title:project.title;
    const description=typeof metadata.description==="string"?metadata.description:`Video from ${project.job.brand?.name||"the selected brand"}.`;
    const tags=Array.isArray(metadata.tags)?metadata.tags.filter((x:any)=>typeof x==="string"):[];
    const result=await uploadYouTubePrivateDraft({brandId:project.job.brandId,video:master,title,description,tags});
    masterVideoId=result.videoId;await db.videoRenderProject.update({where:{id:project.id},data:{youtubeVideoId:result.videoId,youtubePrivacyStatus:"private"}});
    let shortsVideoId:string|null=null,thumbnailUploaded=false,captionsUploaded=false,shortsCaptionsUploaded=false;
    if(vertical){const shortBuffer=await readUploadedFile(vertical.url);if(shortBuffer){try{const shorts=await uploadYouTubePrivateDraft({brandId:project.job.brandId,video:shortBuffer,title:`${title.slice(0,88)} #Shorts`,description,tags:[...tags,"Shorts"]});shortsVideoId=shorts.videoId;}catch{}}}
    const approvedThumbnail=await db.contentVisualAsset.findFirst({where:{businessId:project.businessId,jobId:project.jobId,status:"APPROVED",assetType:"IMAGE",aspectRatio:"16:9",assetUrl:{not:null}},orderBy:{createdAt:"desc"}});
    if(approvedThumbnail?.assetUrl){const image=await readUploadedFile(approvedThumbnail.assetUrl);if(image&&image.length<=2*1024*1024){try{await setYouTubeThumbnail(project.job.brandId,result.videoId,image,approvedThumbnail.mimeType==="image/png"?"image/png":"image/jpeg");thumbnailUploaded=true;}catch{}}}
    const subtitleUrl=variants.find(v=>typeof v.subtitleUrl==="string")?.subtitleUrl;
    if(subtitleUrl){const srt=await readUploadedFile(subtitleUrl);if(srt){const lang=plan.voiceoverLanguage==="Sinhala"?"si":"en";try{await uploadYouTubeCaption({brandId:project.job.brandId,videoId:result.videoId,srt,language:lang,name:`Baza ${plan.voiceoverLanguage||"English"} captions`});captionsUploaded=true;}catch{}if(shortsVideoId){try{await uploadYouTubeCaption({brandId:project.job.brandId,videoId:shortsVideoId,srt,language:lang,name:`Baza ${plan.voiceoverLanguage||"English"} captions`});shortsCaptionsUploaded=true;}catch{}}}}
    await db.videoRenderProject.update({where:{id:project.id},data:{status:"YOUTUBE_PRIVATE_DRAFT",youtubeVideoId:result.videoId,youtubeShortsVideoId:shortsVideoId,youtubePrivacyStatus:"private",renderError:null}});
    return NextResponse.json({uploaded:1,projectId:project.id,videoId:result.videoId,shortsVideoId,privacyStatus:"private",thumbnailUploaded,captionsUploaded,shortsCaptionsUploaded,youtubeStudioUrl:`https://studio.youtube.com/video/${result.videoId}/edit`,shortsStudioUrl:shortsVideoId?`https://studio.youtube.com/video/${shortsVideoId}/edit`:null});
  }catch(error){
    const message=error instanceof Error?error.message:"YouTube upload failed.";
    await db.videoRenderProject.update({where:{id:project.id},data:{status:masterVideoId?"YOUTUBE_PRIVATE_DRAFT":"RENDERED",renderError:message}});
    if(project.job.brandId)await db.brandSocialAccount.updateMany({where:{brandId:project.job.brandId,platform:"YOUTUBE"},data:{lastError:message}});
    return NextResponse.json({error:message,projectId:project.id,uploaded:0},{status:500});
  }
}
