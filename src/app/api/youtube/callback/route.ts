import { NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { db } from "@/lib/db";
import { encryptToken } from "@/lib/tokenCrypto";

function key(){const value=process.env.AUTH_SECRET;if(!value)throw new Error("AUTH_SECRET is not configured");return new TextEncoder().encode(value);}
function redirectTo(request:Request,brandId:string|null,error?:string){const url=new URL("/creative/channels",request.url);if(brandId)url.searchParams.set("brand",brandId);url.searchParams.set(error?"error":"message",error||"YouTube channel connected.");return NextResponse.redirect(url);}
export async function GET(request:Request){
  const url=new URL(request.url),code=url.searchParams.get("code"),state=url.searchParams.get("state"),providerError=url.searchParams.get("error");
  if(providerError)return redirectTo(request,null,"YouTube authorization was cancelled or denied.");
  if(!code||!state)return redirectTo(request,null,"Missing YouTube authorization response.");
  let claims:any;
  try{const verified=await jwtVerify(state,key());claims=verified.payload;}catch{return redirectTo(request,null,"YouTube connection state expired. Please try again.");}
  const brand=await db.brand.findFirst({where:{id:String(claims.brandId),businessId:String(claims.businessId),active:true},select:{id:true}});
  if(!brand)return redirectTo(request,null,"The selected brand is no longer available.");
  try{
    const clientId=process.env.YOUTUBE_CLIENT_ID||process.env.GOOGLE_CLIENT_ID,clientSecret=process.env.GOOGLE_CLIENT_SECRET,redirectUri=process.env.YOUTUBE_REDIRECT_URI;
    if(!clientId||!clientSecret||!redirectUri)return redirectTo(request,brand.id,"YouTube OAuth credentials are not configured.");
    const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,grant_type:"authorization_code"})});
    const tokens:any=await tokenResponse.json();if(!tokenResponse.ok||!tokens.access_token)throw new Error("Google token exchange failed.");
    const channelResponse=await fetch("https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true",{headers:{Authorization:`Bearer ${tokens.access_token}`}});
    const channelData:any=await channelResponse.json();const channel=channelData.items?.[0];
    if(!channel?.id)throw new Error("No YouTube channel was returned. Create or select a YouTube channel and try again.");
    const prior=await db.brandSocialAccount.findUnique({where:{brandId_platform:{brandId:brand.id,platform:"YOUTUBE"}}});
    let refreshToken=tokens.refresh_token;
    if(!refreshToken&&prior){try{refreshToken=JSON.parse((await import("@/lib/tokenCrypto")).decryptToken(prior.accessTokenEncrypted)).refreshToken;}catch{}}
    if(!refreshToken)throw new Error("Google did not return a refresh token. Revoke this app in Google Account permissions and reconnect with consent.");
    const credential=encryptToken(JSON.stringify({accessToken:tokens.access_token,refreshToken,expiresAt:Date.now()+Number(tokens.expires_in||3600)*1000}));
    await db.brandSocialAccount.upsert({where:{brandId_platform:{brandId:brand.id,platform:"YOUTUBE"}},create:{businessId:String(claims.businessId),brandId:brand.id,platform:"YOUTUBE",accessTokenEncrypted:credential,externalAccountId:channel.id,connectedByEmail:String(claims.email||"" )},update:{businessId:String(claims.businessId),accessTokenEncrypted:credential,externalAccountId:channel.id,connectedByEmail:String(claims.email||""),connectedAt:new Date(),lastError:null}});
    return redirectTo(request,brand.id,`YouTube channel ${channel.snippet?.title||channel.id} connected.`);
  }catch(e){return redirectTo(request,brand.id,e instanceof Error?e.message:"YouTube connection failed.");}
}
