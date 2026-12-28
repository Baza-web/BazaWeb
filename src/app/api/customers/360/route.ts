import {NextResponse} from "next/server";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/auth";
import {canCreateOrders,canManageSalesTargets} from "@/lib/rbac";

const channels=["POS","WHATSAPP","EMAIL","SHOPIFY","SELL_ANYTHING","OTHER"] as const;
const purposes=["SERVICE","MARKETING"] as const;
const schema=z.discriminatedUnion("action",[
 z.object({action:z.literal("link_identity"),customerId:z.string().min(1),channel:z.enum(channels),externalId:z.string().trim().max(300).optional(),phone:z.string().trim().max(40).optional(),email:z.string().trim().email().max(254).optional(),displayLabel:z.string().trim().max(120).optional(),verified:z.boolean().default(false)}),
 z.object({action:z.literal("record_consent"),customerId:z.string().min(1),channel:z.enum(channels),purpose:z.enum(purposes),status:z.enum(["GRANTED","WITHDRAWN"]),source:z.string().trim().min(2).max(120),evidenceRef:z.string().trim().min(2).max(500),capturedAt:z.string().datetime()}),
 z.object({action:z.literal("create_task"),customerId:z.string().min(1),channel:z.enum(channels),purpose:z.enum(purposes).default("MARKETING"),title:z.string().trim().min(2).max(160),note:z.string().trim().max(1000).optional(),dueAt:z.string().datetime().optional()}),
 z.object({action:z.literal("complete_task"),taskId:z.string().min(1)})
]);
const normalizePhone=(v?:string)=>v?v.replace(/\D/g,""):null;
const normalizeEmail=(v?:string)=>v?v.trim().toLowerCase():null;

export async function GET(req:Request){
 try{
  const s=await requireSession();
  if(!canCreateOrders(s.roles)&&!canManageSalesTargets(s.roles))return NextResponse.json({error:"Customer intelligence access is restricted."},{status:403});
  const q=new URL(req.url).searchParams.get("q")?.trim()??"";
  const customers=await db.customer.findMany({where:{businessId:s.businessId,...(q?{OR:[{name:{contains:q,mode:"insensitive"}},{phone:{contains:q}},{email:{contains:q,mode:"insensitive"}}]}:{})},include:{channelIdentities:{orderBy:{createdAt:"desc"}},consentEvents:{orderBy:{createdAt:"desc"},take:100},lifecycleTasks:{orderBy:[{status:"asc"},{dueAt:"asc"},{createdAt:"desc"}],take:30},sales:{where:{businessId:s.businessId},select:{id:true,total:true,createdAt:true,paymentStatus:true},orderBy:{createdAt:"desc"},take:100},orders:{where:{businessId:s.businessId},select:{id:true,orderNumber:true,status:true,orderDate:true,orderValue:true,productOrService:true},orderBy:{orderDate:"desc"},take:50}},orderBy:{createdAt:"desc"},take:200});
  const profiles=customers.map(c=>{const latest=new Map<string,typeof c.consentEvents[number]>();for(const ev of c.consentEvents){const key=ev.channel+":"+ev.purpose;if(!latest.has(key))latest.set(key,ev)}return {id:c.id,name:c.name,phone:c.phone,email:c.email,stage:c.stage,branchId:c.branchId,createdAt:c.createdAt.toISOString(),identities:c.channelIdentities.map(i=>({id:i.id,channel:i.channel,externalId:i.externalId,phone:i.normalizedPhone,email:i.normalizedEmail,label:i.displayLabel,verified:i.verified,createdAt:i.createdAt.toISOString()})),consents:[...latest.values()].map(e=>({channel:e.channel,purpose:e.purpose,status:e.status,source:e.source,evidenceRef:e.evidenceRef,capturedAt:e.capturedAt.toISOString()})),tasks:c.lifecycleTasks.map(t=>({id:t.id,channel:t.channel,purpose:t.purpose,title:t.title,note:t.note,dueAt:t.dueAt?.toISOString()??null,status:t.status})),sales:{count:c.sales.length,recordedValue:c.sales.reduce((a,x)=>a+x.total,0),lastSaleAt:c.sales[0]?.createdAt.toISOString()??null,paymentStatuses:[...new Set(c.sales.map(x=>x.paymentStatus))]},orders:c.orders}});return NextResponse.json({customers:profiles,limits:{customers:200,salesPerCustomer:100,ordersPerCustomer:50}});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error("Customer 360 read failed",e);return NextResponse.json({error:"Unable to load Customer 360."},{status:500});}
}
export async function POST(req:Request){
 try{
  const s=await requireSession();if(!canCreateOrders(s.roles))return NextResponse.json({error:"Sales team access is required."},{status:403});
  const d=schema.parse(await req.json());
  if(d.action==="link_identity"){
   const customer=await db.customer.findFirst({where:{id:d.customerId,businessId:s.businessId}});if(!customer)return NextResponse.json({error:"Customer not found in this business."},{status:404});
   const phone=normalizePhone(d.phone),email=normalizeEmail(d.email);
   if(!d.externalId&&!phone&&!email)return NextResponse.json({error:"Provide an external channel ID, phone or email identity."},{status:400});
   if(d.externalId){const exists=await db.customerChannelIdentity.findFirst({where:{businessId:s.businessId,channel:d.channel,externalId:d.externalId}});if(exists&&exists.customerId!==customer.id)return NextResponse.json({error:"This channel ID is already linked to another customer. No merge was performed."},{status:409});}
   const row=await db.customerChannelIdentity.create({data:{businessId:s.businessId,customerId:customer.id,channel:d.channel,externalId:d.externalId??null,normalizedPhone:phone,normalizedEmail:email,displayLabel:d.displayLabel??null,verified:d.verified,linkedById:s.staffId}});
   return NextResponse.json({success:true,identityId:row.id,merged:false},{status:201});
  }
  if(d.action==="record_consent"){
   if(!canManageSalesTargets(s.roles))return NextResponse.json({error:"Manager approval is required to record customer consent."},{status:403});
   const customer=await db.customer.findFirst({where:{id:d.customerId,businessId:s.businessId},select:{id:true}});if(!customer)return NextResponse.json({error:"Customer not found in this business."},{status:404});
   const event=await db.customerConsentEvent.create({data:{businessId:s.businessId,customerId:customer.id,channel:d.channel,purpose:d.purpose,status:d.status,source:d.source,evidenceRef:d.evidenceRef,capturedAt:new Date(d.capturedAt),recordedById:s.staffId}});
   return NextResponse.json({success:true,eventId:event.id},{status:201});
  }
  if(d.action==="create_task"){
   const customer=await db.customer.findFirst({where:{id:d.customerId,businessId:s.businessId},select:{id:true}});if(!customer)return NextResponse.json({error:"Customer not found in this business."},{status:404});
   const row=await db.customerLifecycleTask.create({data:{businessId:s.businessId,customerId:customer.id,channel:d.channel,purpose:d.purpose,title:d.title,note:d.note??null,dueAt:d.dueAt?new Date(d.dueAt):null,createdById:s.staffId}});
   return NextResponse.json({success:true,taskId:row.id,status:row.status},{status:201});
  }
  if(d.action==="complete_task"){
   const task=await db.customerLifecycleTask.findFirst({where:{id:d.taskId,businessId:s.businessId,status:"OPEN"}});if(!task)return NextResponse.json({error:"Open lifecycle task not found."},{status:404});
   await db.customerLifecycleTask.update({where:{id:task.id},data:{status:"COMPLETED",completedById:s.staffId,completedAt:new Date()}});return NextResponse.json({success:true,status:"COMPLETED"});
  }
  return NextResponse.json({error:"Unsupported action."},{status:400});
 }catch(e){if(e instanceof z.ZodError)return NextResponse.json({error:"Invalid Customer 360 action details."},{status:400});if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error("Customer 360 action failed",e);return NextResponse.json({error:"Unable to update Customer 360."},{status:500});}
}
