import crypto from "node:crypto";
import "server-only";
import { db } from "@/lib/db";
import { decryptToken, encryptToken } from "@/lib/tokenCrypto";

type StoredYouTubeCredential={accessToken:string;refreshToken:string;expiresAt:number};
export async function getYouTubeAccessToken(brandId:string){
  const row=await db.brandSocialAccount.findUnique({where:{brandId_platform:{brandId,platform:"YOUTUBE"}}});
  if(!row)return null;
  let credential:StoredYouTubeCredential;
  try{credential=JSON.parse(decryptToken(row.accessTokenEncrypted));}catch{return null;}
  if(credential.expiresAt>Date.now()+60_000)return credential.accessToken;
  const clientId=process.env.YOUTUBE_CLIENT_ID||process.env.GOOGLE_CLIENT_ID,clientSecret=process.env.GOOGLE_CLIENT_SECRET;
  if(!clientId||!clientSecret||!credential.refreshToken)return null;
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:credential.refreshToken,grant_type:"refresh_token"})});
  const result:any=await response.json();
  if(!response.ok||!result.access_token){await db.brandSocialAccount.update({where:{id:row.id},data:{lastError:"YouTube token refresh failed. Reconnect the channel."}});return null;}
  const next={accessToken:result.access_token,refreshToken:credential.refreshToken,expiresAt:Date.now()+Number(result.expires_in||3600)*1000};
  await db.brandSocialAccount.update({where:{id:row.id},data:{accessTokenEncrypted:encryptToken(JSON.stringify(next)),lastError:null}});
  return next.accessToken;
}

export async function uploadYouTubePrivateDraft(params:{brandId:string;video:Buffer;title:string;description:string;tags:string[];mimeType?:string}){
  const accessToken=await getYouTubeAccessToken(params.brandId);
  if(!accessToken)throw new Error("YouTube channel is not connected or its token has expired. Reconnect the channel.");
  const metadata={snippet:{title:params.title.slice(0,100),description:params.description.slice(0,5000),tags:params.tags.slice(0,20),categoryId:"26"},status:{privacyStatus:"private",selfDeclaredMadeForKids:false}};
  const init=await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",{method:"POST",headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":params.mimeType||"video/mp4","X-Upload-Content-Length":String(params.video.length)},body:JSON.stringify(metadata)});
  if(!init.ok)throw new Error(`YouTube upload session failed (${init.status}).`);
  const uploadUrl=init.headers.get("location");if(!uploadUrl)throw new Error("YouTube did not return a resumable upload URL.");
  const uploaded=await fetch(uploadUrl,{method:"PUT",headers:{"Content-Type":params.mimeType||"video/mp4","Content-Length":String(params.video.length)},body:new Uint8Array(params.video)});
  const data:any=await uploaded.json().catch(()=>({}));
  if(!uploaded.ok||!data.id)throw new Error(`YouTube video upload failed (${uploaded.status}).`);
  return {videoId:data.id,privacyStatus:data.status?.privacyStatus||"private"};
}

export async function setYouTubeThumbnail(brandId:string,videoId:string,image:Buffer,mimeType:"image/jpeg"|"image/png"="image/jpeg"){
  if(image.length>2*1024*1024)throw new Error("YouTube thumbnail must be 2 MB or smaller.");
  const token=await getYouTubeAccessToken(brandId);if(!token)throw new Error("YouTube channel is not connected.");
  const response=await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":mimeType,"Content-Length":String(image.length)},body:new Uint8Array(image)});
  if(!response.ok)throw new Error(`YouTube thumbnail upload failed (${response.status}).`);
  return true;
}

export async function uploadYouTubeCaption(params:{brandId:string;videoId:string;srt:Buffer;language:"en"|"si";name:string}){
  const token=await getYouTubeAccessToken(params.brandId);if(!token)throw new Error("YouTube channel is not connected.");
  const boundary=`baza_${crypto.randomUUID().replace(/-/g,"")}`;
  const metadata={snippet:{videoId:params.videoId,language:params.language,name:params.name,isDraft:false}};
  const body=Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: application/octet-stream\r\nContent-Transfer-Encoding: binary\r\n\r\n`),
    params.srt,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const response=await fetch("https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart",{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":`multipart/related; boundary=${boundary}`,"Content-Length":String(body.length)},body:new Uint8Array(body)});
  if(!response.ok)throw new Error(`YouTube captions upload failed (${response.status}).`);
  return true;
}
