import { NextResponse } from "next/server";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { readUploadedFile, saveGeneratedMedia } from "@/lib/uploads";

export const runtime="nodejs";
export const maxDuration=900;
const execFile=promisify(execFileCallback);
const PROFILES=[{name:"vertical-short",width:1080,height:1920},{name:"youtube-landscape",width:1920,height:1080},{name:"square-feed",width:1080,height:1080},{name:"portrait-feed",width:1080,height:1350}];

async function makeVoiceover(script:string,dir:string){
  const key=process.env.ELEVENLABS_API_KEY,voice=process.env.ELEVENLABS_VOICE_ID;
  if(!key||!voice||!script.trim())return null;
  const response=await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`,{method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json","Accept":"audio/mpeg"},body:JSON.stringify({text:script.slice(0,5000),model_id:process.env.ELEVENLABS_MODEL_ID||"eleven_multilingual_v2",voice_settings:{stability:0.45,similarity_boost:0.75}})});
  if(!response.ok)throw new Error(`Voiceover provider failed (${response.status}).`);
  const buffer=Buffer.from(await response.arrayBuffer());if(buffer.length>25*1024*1024)throw new Error("Generated voiceover exceeds 25 MB.");
  const file=path.join(dir,"voiceover.mp3");await writeFile(file,buffer);return file;
}
function srtTime(ms:number){const total=Math.max(0,ms);const h=Math.floor(total/3600000),m=Math.floor(total%3600000/60000),s=Math.floor(total%60000/1000),millis=total%1000;return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")},${String(millis).padStart(3,"0")}`;}
export async function GET(request:Request){
  const secret=process.env.CRON_TOKEN;if(!secret)return NextResponse.json({error:"CRON_TOKEN is not configured."},{status:500});
  if(new URL(request.url).searchParams.get("token")!==secret)return NextResponse.json({error:"Forbidden"},{status:403});
  await db.videoRenderProject.updateMany({where:{status:"RENDERING",updatedAt:{lt:new Date(Date.now()-60*60*1000)}},data:{status:"FAILED",renderError:"Render worker timed out. A manager can retry this project."}});
  const project=await db.videoRenderProject.findFirst({where:{status:"APPROVED"},orderBy:{createdAt:"asc"}});
  if(!project)return NextResponse.json({message:"No approved video projects are waiting for rendering.",rendered:0});
  const claim=await db.videoRenderProject.updateMany({where:{id:project.id,status:"APPROVED"},data:{status:"RENDERING",renderError:null}});
  if(!claim.count)return NextResponse.json({message:"Project was claimed by another worker.",rendered:0});
  const dir=await mkdtemp(path.join(tmpdir(),"baza-video-"));
  try{
    const assets=await db.contentVisualAsset.findMany({where:{businessId:project.businessId,jobId:project.jobId,status:"APPROVED",assetType:"IMAGE",assetUrl:{not:null}},orderBy:{createdAt:"asc"},take:8});
    const imageFiles:string[]=[];
    for(const asset of assets){if(!asset.assetUrl)continue;const buffer=await readUploadedFile(asset.assetUrl);if(!buffer)continue;const ext=asset.mimeType==="image/png"?"png":"jpg";const file=path.join(dir,`image-${imageFiles.length}.${ext}`);await writeFile(file,buffer);imageFiles.push(file);}
    if(!imageFiles.length)throw new Error("Approve at least one campaign image before rendering this video.");
    const plan=project.editPlan as any,script=typeof plan.voiceoverScript==="string"?plan.voiceoverScript:"";
    let audioFile:string|null=null,voiceoverStatus="not_configured";
    if(process.env.ELEVENLABS_API_KEY&&process.env.ELEVENLABS_VOICE_ID&&script.trim()){audioFile=await makeVoiceover(script,dir);voiceoverStatus=audioFile?"generated":"failed";}
    const duration=Math.max(12,Math.min(60,imageFiles.length*6));
    const list=imageFiles.map((file)=>`file '${file}'\nduration ${(duration/imageFiles.length).toFixed(2)}`).join("\n")+(`\nfile '${imageFiles[imageFiles.length-1]}'\n`);
    const listPath=path.join(dir,"images.txt");await writeFile(listPath,list);
    const subtitleText=script.trim()?[`1\n${srtTime(0)} --> ${srtTime(duration*1000)}\n${script.trim().replace(/\n/g," ")}\n`].join("\n"):"";
    let subtitleUrl:string|null=null;if(subtitleText)subtitleUrl=await saveGeneratedMedia(Buffer.from(subtitleText),"creative/subtitles","srt","application/x-subrip");
    const variants:any[]=[];
    for(const profile of PROFILES){
      const output=path.join(dir,`${profile.name}.mp4`);
      const args=["-y","-hide_banner","-loglevel","error","-f","concat","-safe","0","-i",listPath];
      if(audioFile)args.push("-i",audioFile);
      args.push("-vf",`scale=${profile.width}:${profile.height}:force_original_aspect_ratio=decrease,pad=${profile.width}:${profile.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30`);
      args.push("-map","0:v:0");
      if(audioFile)args.push("-map","1:a:0","-c:a","aac","-b:a","160k","-shortest");else args.push("-an","-t",String(duration));
      args.push("-c:v","libx264","-preset",process.env.FFMPEG_PRESET||"veryfast","-crf","23","-pix_fmt","yuv420p","-movflags","+faststart",output);
      await execFile(process.env.FFMPEG_PATH||"ffmpeg",args,{timeout:240000,maxBuffer:2*1024*1024});
      const video=await readFile(output);
      if(video.length>200*1024*1024)throw new Error(`Rendered ${profile.name} exceeds the 200 MB storage limit.`);
      const url=await saveGeneratedMedia(video,`business-${project.businessId}/video-renders`,"mp4","video/mp4");
      variants.push({...profile,url,bytes:video.length,voiceover:voiceoverStatus,subtitleUrl});
    }
    const primary=variants.find(v=>v.name==="youtube-landscape")||variants[0];
    await db.videoRenderProject.update({where:{id:project.id},data:{status:"RENDERED",renderedAssetUrl:primary.url,renderedMimeType:"video/mp4",renderedAt:new Date(),renderVariants:variants,renderError:null}});
    return NextResponse.json({rendered:1,projectId:project.id,variants:variants.map(({name,width,height,url,voiceover,subtitleUrl})=>({name,width,height,url,voiceover,subtitleUrl}))});
  }catch(error){
    const message=error instanceof Error?error.message:"Video rendering failed.";
    await db.videoRenderProject.update({where:{id:project.id},data:{status:"FAILED",renderError:message}});
    return NextResponse.json({error:message,projectId:project.id,rendered:0},{status:500});
  }finally{await rm(dir,{recursive:true,force:true});}
}
