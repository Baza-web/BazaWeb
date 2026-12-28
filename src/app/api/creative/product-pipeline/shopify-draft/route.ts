import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { getBrandAccount } from "@/lib/brandSocialAccounts";
import { createShopifyDraftProduct, ShopifyApiError } from "@/lib/shopify";
import { readUploadedFile } from "@/lib/uploads";

export const runtime="nodejs";
export const maxDuration=120;
const schema=z.object({listingRunId:z.string().min(1),confirmCreateDraft:z.literal(true)});
export async function POST(request:Request){
 try{
  const s=await requireSession();
  if(!canManageIntegrations(s.roles))return NextResponse.json({error:"Only Owner/Admin can create products in a connected Shopify store."},{status:403});
  const d=schema.parse(await request.json());
  const draft=await db.productDraft.findFirst({where:{listingRunId:d.listingRunId,businessId:s.businessId},include:{brand:true,listingRun:{include:{agent:true}},}});
  if(!draft)return NextResponse.json({error:"Product pipeline draft not found."},{status:404});
  if(draft.shopifyProductGid)return NextResponse.json({error:draft.shopifyProductGid==="CREATING"?"Shopify draft creation is already in progress or needs manual reconciliation. Check Shopify Admin before retrying.":"This listing already has a Shopify draft.",adminUrl:draft.shopifyAdminUrl},{status:409});

  const listingRun=draft.listingRun;
  if(listingRun.status!=="APPROVED")return NextResponse.json({error:"The product listing must be approved in the Approval Centre before Shopify creation."},{status:409});
  const visual=await db.agentRun.findFirst({where:{id:draft.sourceVisualRunId,businessId:s.businessId,status:"APPROVED"},select:{id:true,output:true}});
  if(!visual)return NextResponse.json({error:"The source visual must also be approved before Shopify creation."},{status:409});
  const listing=listingRun.output as Record<string,unknown>;
  if(listing.kind!=="PRODUCT_LISTING_DRAFT"||typeof listing.title!=="string"||typeof listing.descriptionHtml!=="string")return NextResponse.json({error:"Approved listing data is incomplete."},{status:400});
  const visualOutput=visual.output as Record<string,unknown>;
  const imageUrl=visualOutput.imageUrl;
  if(typeof imageUrl!=="string"||(!imageUrl.startsWith("/uploads/creative/design-studio/")&&!imageUrl.startsWith("https://")))return NextResponse.json({error:"The approved visual image is unavailable or not a supported stored image."},{status:400});
  const image=await readUploadedFile(imageUrl);
  if(!image)return NextResponse.json({error:"Could not retrieve the approved visual image."},{status:404});
  const account=await getBrandAccount(draft.brandId,"SHOPIFY");
  if(!account)return NextResponse.json({error:"Connect Shopify for this brand in Creative Hub → Channels first."},{status:409});
  const claim=await db.productDraft.updateMany({where:{id:draft.id,businessId:s.businessId,shopifyProductGid:null},data:{shopifyProductGid:"CREATING"}});
  if(claim.count!==1)return NextResponse.json({error:"Another request is creating this Shopify draft. Refresh and check Shopify Admin."},{status:409});
  const product=await createShopifyDraftProduct(account.externalAccountId,account.accessToken,{
   title:listing.title,
   descriptionHtml:listing.descriptionHtml,
   productType:typeof listing.productType==="string"?listing.productType:"Jewellery",
   vendor:draft.brand.name,
   tags:Array.isArray(listing.tags)?listing.tags.filter((x):x is string=>typeof x==="string"):[],
   seoTitle:typeof listing.seoTitle==="string"?listing.seoTitle:listing.title,
   seoDescription:typeof listing.seoDescription==="string"?listing.seoDescription:"",
   image:{buffer:image,filename:"baza-approved-jewellery-concept.png",alt:typeof listing.imageAlt==="string"?listing.imageAlt:listing.title},
  });
  const updated=await db.productDraft.update({where:{id:draft.id},data:{shopifyProductGid:product.id,shopifyAdminUrl:product.adminUrl}});
  return NextResponse.json({productDraftId:updated.id,shopifyProductGid:product.id,title:product.title,status:product.status,adminUrl:product.adminUrl,notice:"Created as an unpublished Shopify draft. Price, SKU, inventory, variants and final product specifications still require staff completion."},{status:201});
 }catch(e){
  if(e instanceof z.ZodError)return NextResponse.json({error:"Confirm the draft creation request."},{status:400});
  if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});
  if(e instanceof ShopifyApiError){console.error("Shopify draft creation failed:",e.message);return NextResponse.json({error:e.message},{status:502});}
  console.error("Shopify product pipeline failed:",e);
  return NextResponse.json({error:"Unable to create the Shopify draft. Check the brand connection and retry after reviewing Shopify Admin."},{status:500});
 }
}
