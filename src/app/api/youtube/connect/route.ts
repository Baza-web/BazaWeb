import { NextResponse } from "next/server";
import { SignJWT } from "jose";
import { requireSession } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { db } from "@/lib/db";

function key(){const value=process.env.AUTH_SECRET;if(!value)throw new Error("AUTH_SECRET is not configured");return new TextEncoder().encode(value);}
export async function GET(request:Request){
  try{
    const session=await requireSession();
    if(!canManageIntegrations(session.roles))return NextResponse.json({error:"Only integration managers can connect YouTube."},{status:403});
    const url=new URL(request.url),brandId=url.searchParams.get("brandId")||"";
    const brand=await db.brand.findFirst({where:{id:brandId,businessId:session.businessId,active:true},select:{id:true}});
    if(!brand)return NextResponse.json({error:"Select a valid brand in this business."},{status:404});
    const clientId=process.env.YOUTUBE_CLIENT_ID||process.env.GOOGLE_CLIENT_ID;
    const redirectUri=process.env.YOUTUBE_REDIRECT_URI;
    if(!clientId||!process.env.GOOGLE_CLIENT_SECRET||!redirectUri)return NextResponse.json({error:"Configure YOUTUBE_CLIENT_ID (or GOOGLE_CLIENT_ID), GOOGLE_CLIENT_SECRET and YOUTUBE_REDIRECT_URI."},{status:503});
    const state=await new SignJWT({staffId:session.staffId,businessId:session.businessId,brandId:brand.id,email:session.email})
      .setProtectedHeader({alg:"HS256"}).setIssuedAt().setExpirationTime("10m").sign(key());
    const oauth=new URL("https://accounts.google.com/o/oauth2/v2/auth");
    oauth.searchParams.set("client_id",clientId);oauth.searchParams.set("redirect_uri",redirectUri);
    oauth.searchParams.set("response_type","code");oauth.searchParams.set("scope","https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/yt-analytics.readonly");
    oauth.searchParams.set("access_type","offline");oauth.searchParams.set("prompt","consent");oauth.searchParams.set("include_granted_scopes","true");oauth.searchParams.set("state",state);
    return NextResponse.redirect(oauth);
  }catch{return NextResponse.json({error:"Unable to start YouTube connection."},{status:500});}
}
