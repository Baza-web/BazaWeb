import {NextResponse} from "next/server";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/auth";
import {canViewCost} from "@/lib/rbac";
export const runtime="nodejs";
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
export async function GET(){try{const s=await requireSession();if(!canViewCost(s.roles))return NextResponse.json({error:"Cost and profitability access is restricted to Owner, Admin and Accountant."},{status:403});
const jobs=await db.manufacturingJob.findMany({where:{businessId:s.businessId},include:{order:{select:{orderNumber:true,productOrService:true,quantity:true,status:true}},assignedStaff:{select:{name:true}},productDraft:{include:{brand:{select:{name:true}}}},costings:{orderBy:{version:"desc"},take:1},materialMovements:{include:{lot:{select:{lotNumber:true,materialName:true,kind:true,unit:true,unitCost:true,currency:true}}},orderBy:{createdAt:"asc"}}},orderBy:{createdAt:"desc"},take:200});
const rows=jobs.map(job=>{const buckets:Record<string,{gross:number;returns:number;net:number;lines:any[]}>={};for(const m of job.materialMovements){const currency=m.lot.currency;const b=buckets[currency]??(buckets[currency]={gross:0,returns:0,net:0,lines:[]});const amount=m.quantity*m.unitCostSnapshot;const positive=m.type==="CONSUMPTION"||m.type==="ADJUSTMENT_OUT";const negative=m.type==="RETURN"||m.type==="ADJUSTMENT_IN";if(positive){b.gross+=amount;b.net+=amount;}if(negative){b.returns+=amount;b.net-=amount;}b.lines.push({id:m.id,type:m.type,quantity:m.quantity,unit:m.lot.unit,unitCost:m.unitCostSnapshot,amount:round(amount),lotNumber:m.lot.lotNumber,material:m.lot.materialName,kind:m.lot.kind,createdAt:m.createdAt,reference:m.reference,notes:m.notes});}
const actualByCurrency=Object.fromEntries(Object.entries(buckets).map(([currency,b])=>[currency,{gross:round(b.gross),returns:round(b.returns),net:round(b.net),lines:b.lines}]));
const latest=job.costings[0]??null;const estimate=latest?{currency:latest.currency,unitCost:latest.unitCost,totalCost:latest.totalCost,version:latest.version}:null;
const actualCurrencies=Object.keys(actualByCurrency);const comparable=!!estimate&&actualCurrencies.length===1&&actualCurrencies[0]===estimate.currency;
const actualNet=comparable?actualByCurrency[estimate!.currency].net:null;
const variance=actualNet!==null&&estimate?round(actualNet-estimate.totalCost):null;
return{id:job.id,orderNumber:job.order.orderNumber,product:job.order.productOrService,quantity:job.order.quantity,orderStatus:job.order.status,jobStatus:job.status,brand:job.productDraft.brand.name,craftsman:job.assignedStaff.name,estimate,actualByCurrency,comparable,variance,materialCount:job.materialMovements.length};});
return NextResponse.json({jobs:rows,generatedAt:new Date().toISOString()});}catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error(e);return NextResponse.json({error:"Unable to build workshop reconciliation."},{status:500});}}
