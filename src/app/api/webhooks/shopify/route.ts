import {NextResponse} from "next/server";
import crypto from "node:crypto";
import {db} from "@/lib/db";
import {decryptToken} from "@/lib/tokenCrypto";
export const runtime="nodejs";
function secureEqual(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function money(v:any){const n=Number(v??0);return Number.isFinite(n)?n:0;}
function normalizeDomain(v:string){return v.trim().toLowerCase().replace(/^https?:\/\//,"").replace(/\/$/,"");}
function credentialSecret(encrypted:string){const packed=JSON.parse(decryptToken(encrypted));if(!packed.clientSecret)throw new Error("Shopify webhook secret is unavailable.");return String(packed.clientSecret);}
export async function POST(request:Request){
 const raw=await request.text();
 const domain=normalizeDomain(request.headers.get("x-shopify-shop-domain")||"");
 const signature=request.headers.get("x-shopify-hmac-sha256")||"";
 const webhookId=request.headers.get("x-shopify-webhook-id")||"";
 const topic=(request.headers.get("x-shopify-topic")||"").toLowerCase();
 if(!domain||!signature||!webhookId||!topic)return NextResponse.json({error:"Missing Shopify webhook headers."},{status:400});
 const account=await db.brandSocialAccount.findFirst({where:{platform:"SHOPIFY",externalAccountId:domain},select:{id:true,businessId:true,brandId:true,accessTokenEncrypted:true}});
 if(!account)return NextResponse.json({error:"Shopify store is not connected."},{status:404});
 let secret:string;try{secret=credentialSecret(account.accessTokenEncrypted);}catch{return NextResponse.json({error:"Shopify connection credentials are invalid."},{status:401});}
 const expected=crypto.createHmac("sha256",secret).update(raw,"utf8").digest("base64");
 if(!secureEqual(signature,expected))return NextResponse.json({error:"Invalid Shopify webhook signature."},{status:401});
 let payload:any;try{payload=JSON.parse(raw);}catch{return NextResponse.json({error:"Invalid JSON payload."},{status:400});}
 const externalResourceId=String(payload.id??payload.order_id??"");
 if(!externalResourceId)return NextResponse.json({error:"Shopify resource ID is missing."},{status:400});
 let prior=await db.shopifyWebhookEvent.findUnique({where:{businessId_shopDomain_webhookId:{businessId:account.businessId,shopDomain:domain,webhookId}}});
 if(prior&&(prior.status==="PROCESSED"||prior.status==="IGNORED"))return NextResponse.json({received:true,duplicate:true});
 if(prior){await db.shopifyWebhookEvent.update({where:{id:prior.id},data:{status:"PROCESSING",errorMessage:null,processedAt:null}});}
 else{try{await db.shopifyWebhookEvent.create({data:{businessId:account.businessId,shopDomain:domain,webhookId,topic,externalResourceId,status:"PROCESSING"}});}catch(e:any){if(e?.code==="P2002")return NextResponse.json({received:true,duplicate:true});throw e;}}
 try{
  if(topic==="orders/create"||topic==="orders/updated"||topic==="orders/paid"||topic==="orders/cancelled"){
   const currency=String(payload.currency||payload.presentment_currency||"LKR").toUpperCase();
   const gross=money(payload.total_price);
   const refunded=money(payload.total_refunded);
   const current=payload.current_total_price!==undefined?money(payload.current_total_price):Math.max(0,gross-refunded);
   const customer=payload.customer||{};
   const address=payload.billing_address||payload.shipping_address||{};
   const name=[customer.first_name||address.first_name,customer.last_name||address.last_name].filter(Boolean).join(" ")||null;
   const syncedOrder=await db.shopifyCommerceOrder.upsert({where:{businessId_shopDomain_externalOrderId:{businessId:account.businessId,shopDomain:domain,externalOrderId:String(payload.id)}},create:{businessId:account.businessId,brandId:account.brandId,shopDomain:domain,externalOrderId:String(payload.id),orderNumber:String(payload.name||payload.order_number||""),customerExternalId:customer.id?String(customer.id):null,customerEmail:customer.email||payload.email||null,customerName:name,currency,subtotal:money(payload.subtotal_price),discountTotal:money(payload.total_discounts),taxTotal:money(payload.total_tax),shippingTotal:money(payload.total_shipping_price_set?.shop_money?.amount),grossTotal:gross,refundTotal:refunded,netTotal:current,financialStatus:payload.financial_status||null,fulfillmentStatus:payload.fulfillment_status||null,cancelledAt:payload.cancelled_at?new Date(payload.cancelled_at):null,processedAt:payload.processed_at?new Date(payload.processed_at):null,sourceName:payload.source_name||null,rawPayload:payload},update:{brandId:account.brandId,orderNumber:String(payload.name||payload.order_number||""),customerExternalId:customer.id?String(customer.id):null,customerEmail:customer.email||payload.email||null,customerName:name,currency,subtotal:money(payload.subtotal_price),discountTotal:money(payload.total_discounts),taxTotal:money(payload.total_tax),shippingTotal:money(payload.total_shipping_price_set?.shop_money?.amount),grossTotal:gross,refundTotal:refunded,netTotal:current,financialStatus:payload.financial_status||null,fulfillmentStatus:payload.fulfillment_status||null,cancelledAt:payload.cancelled_at?new Date(payload.cancelled_at):null,processedAt:payload.processed_at?new Date(payload.processed_at):null,sourceName:payload.source_name||null,rawPayload:payload,lastSyncedAt:new Date()}});
   await db.marketingRevenueReconciliation.upsert({where:{businessId_source_externalReference:{businessId:account.businessId,source:"SHOPIFY",externalReference:domain+":"+syncedOrder.externalOrderId}},create:{businessId:account.businessId,source:"SHOPIFY",externalReference:domain+":"+syncedOrder.externalOrderId,currency:syncedOrder.currency,importedAmount:syncedOrder.netTotal,status:"PENDING",decisionNote:"Imported from signed Shopify webhook; awaiting manager reconciliation to an ERP Sale or Order."},update:{currency:syncedOrder.currency,importedAmount:syncedOrder.netTotal}});

  }else if(topic==="refunds/create"){
   const orderId=String(payload.order_id);const order=await db.shopifyCommerceOrder.findUnique({where:{businessId_shopDomain_externalOrderId:{businessId:account.businessId,shopDomain:domain,externalOrderId:orderId}}});
   if(!order)throw new Error("Refund received before the order was synchronised. Re-sync the order before processing this refund.");
   const refundAmount=(payload.transactions||[]).filter((t:any)=>String(t.kind).toLowerCase()==="refund"&&String(t.status).toLowerCase()==="success").reduce((sum:number,t:any)=>sum+money(t.amount),0);
   const refundId=String(payload.id||"");if(!refundId)throw new Error("Shopify refund ID is missing.");
   await db.shopifyCommerceRefund.createMany({data:[{businessId:account.businessId,orderId:order.id,shopDomain:domain,externalRefundId:refundId,amount:refundAmount,currency:order.currency,rawPayload:payload}],skipDuplicates:true});
   const refundAggregate=await db.shopifyCommerceRefund.aggregate({where:{businessId:account.businessId,orderId:order.id},_sum:{amount:true}});
   const nextRefund=Math.min(order.grossTotal,money(refundAggregate._sum.amount));
   await db.shopifyCommerceOrder.update({where:{id:order.id},data:{refundTotal:nextRefund,netTotal:Math.max(0,order.grossTotal-nextRefund),rawPayload:{...((order.rawPayload as any)||{}),latestRefund:payload},lastSyncedAt:new Date()}});
   await db.marketingRevenueReconciliation.updateMany({where:{businessId:account.businessId,source:"SHOPIFY",externalReference:domain+":"+order.externalOrderId},data:{currency:order.currency,importedAmount:Math.max(0,order.grossTotal-nextRefund),status:"NEEDS_REVIEW",decisionNote:"Shopify refund received. Reconcile the revised net order value against the ERP Sale before relying on the prior attribution."}});

  }else{
   await db.shopifyWebhookEvent.update({where:{businessId_shopDomain_webhookId:{businessId:account.businessId,shopDomain:domain,webhookId}},data:{status:"IGNORED",processedAt:new Date()}});
   return NextResponse.json({received:true,ignored:true,topic});
  }
  await db.shopifyWebhookEvent.update({where:{businessId_shopDomain_webhookId:{businessId:account.businessId,shopDomain:domain,webhookId}},data:{status:"PROCESSED",processedAt:new Date()}});
  return NextResponse.json({received:true,processed:true,topic});
 }catch(e){
  const message=e instanceof Error?e.message:"Shopify webhook processing failed.";
  await db.shopifyWebhookEvent.update({where:{businessId_shopDomain_webhookId:{businessId:account.businessId,shopDomain:domain,webhookId}},data:{status:"FAILED",errorMessage:message,processedAt:new Date()}});
  return NextResponse.json({error:message},{status:500});
 }
}
