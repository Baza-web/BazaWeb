import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readUploadedFile } from "@/lib/uploads";
import { uploadYouTubePrivateDraft } from "@/lib/youtube";

export const runtime="nodejs";
export const maxDuration=900;
export async function GET(request:Request){
  const secret=process.env.CRON_TOKEN;if(!secret)return NextResponse.json({error:"CRON_TOKEN is not configured."},{status:500});
  if(new URL(request.url).searchParams.get("token")!==secret)return NextResponse.json({error:"Forbidden"},{status:403});
  const project=await db.videoRenderProject.findFirst({where:{status:"RENDERED",sourcePlatform:"YOUTUBE",youtubeVideoId:null,renderedAssetUrl:{not:null}},include:{job:{select:{brandId:true,brand:{select:{name:true}}}}},orderBy:{renderedAt:"asc"}});
  if(!project)return NextResponse.json({message:"No rendered YouTube projects are waiting for private upload.",uploaded:0});
  const claim=await db.videoRenderProject.updateMany({where:{id:project.id,status:"RENDERED",youtubeVideoId:null},data:{status:"YOUTUBE_UPLOADING",renderError:null}});
  if(!claim.count)return NextResponse.json({message:"Project was claimed by another worker.",uploaded:0});
  try{
    if(!project.job.brandId)throw new Error("The production package is not linked to a brand.");
    const video=await readUploadedFile(project.renderedAssetUrl!);if(!video)throw new Error("Rendered MP4 could not be read from shared storage.");
    const plan=project.editPlan as any,metadata=plan.youtubeMetadata||{};
    const result=await uploadYouTubePrivateDraft({brandId:project.job.brandId,video,title:typeof metadata.title==="string"?metadata.title:project.title,description:typeof metadata.description==="string"?metadata.description:`Video from ${project.job.brand?.name||"the selected brand"}.`,tags:Array.isArray(metadata.tags)?metadata.tags.filter((x:any)=>typeof x==="string"):[]});
    await db.videoRenderProject.update({where:{id:project.id},data:{status:"YOUTUBE_PRIVATE_DRAFT",youtubeVideoId:result.videoId,youtubePrivacyStatus:"private",renderError:null}});
    return NextResponse.json({uploaded:1,projectId:project.id,videoId:result.videoId,privacyStatus:"private",youtubeStudioUrl:`https://studio.youtube.com/video/${result.videoId}/edit`});
  }catch(error){
    const message=error instanceof Error?error.message:"YouTube upload failed.";
    await db.videoRenderProject.update({where:{id:project.id},data:{status:"RENDERED",renderError:message}});
    if(project.job.brandId)await db.brandSocialAccount.updateMany({where:{brandId:project.job.brandId,platform:"YOUTUBE"},data:{lastError:message}});
    return NextResponse.json({error:message,projectId:project.id,uploaded:0},{status:500});
  }
}
