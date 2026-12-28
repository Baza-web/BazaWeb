import {NextResponse} from "next/server";
import {db} from "@/lib/db";
import {requireSession} from "@/lib/auth";
import {canCreateOrders,canViewCost} from "@/lib/rbac";

const TARGETS={orders:210,revenue:5250000,averageOrderValue:25000};
const monthStart=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),1);
const addMonths=(d:Date,n:number)=>new Date(d.getFullYear(),d.getMonth()+n,1);
const round=(n:number)=>Math.round(n*100)/100;

export async function GET(){
 try{
  const s=await requireSession();
  if(!canCreateOrders(s.roles)&&!canViewCost(s.roles))return NextResponse.json({error:"Sales intelligence access is restricted to authorized sales and management roles."},{status:403});
  const now=new Date(),thisMonth=monthStart(now),threeMonthsAgo=addMonths(thisMonth,-3),sixMonthsAgo=addMonths(thisMonth,-6);
  const [sales,orders,customers]=await Promise.all([
   db.sale.findMany({where:{businessId:s.businessId,createdAt:{gte:sixMonthsAgo,lte:now}},select:{id:true,customerId:true,total:true,createdAt:true,brandId:true,staffId:true,paymentStatus:true}}),
   db.order.findMany({where:{businessId:s.businessId,orderDate:{gte:sixMonthsAgo,lte:now},status:{not:"CANCELLED"}},select:{id:true,orderValue:true,orderDate:true,brandId:true,status:true}}),
   db.customer.findMany({where:{businessId:s.businessId},select:{id:true,name:true,phone:true,createdAt:true,stage:true}})
  ]);
  const completedMonths=[-3,-2,-1].map(offset=>{const start=addMonths(thisMonth,offset),end=addMonths(thisMonth,offset+1);const rows=sales.filter(x=>x.createdAt>=start&&x.createdAt<end);return {month:start.toISOString(),sales:rows.length,recordedSalesValue:round(rows.reduce((a,x)=>a+x.total,0))}});
  const monthlyAvg=completedMonths.reduce((a,x)=>a+x.recordedSalesValue,0)/3;
  const monthlyOrderAvg=completedMonths.reduce((a,x)=>a+x.sales,0)/3;
  const elapsed=Math.max(1,Math.min(now.getDate(),new Date(now.getFullYear(),now.getMonth()+1,0).getDate()));
  const daysInMonth=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
  const currentSales=sales.filter(x=>x.createdAt>=thisMonth);
  const currentValue=currentSales.reduce((a,x)=>a+x.total,0);
  const paceForecast=round(currentValue/elapsed*daysInMonth);
  const trendForecast=round(monthlyAvg);
  const forecast=round(paceForecast*0.5+trendForecast*0.5);
  const customerSales=new Map<string,typeof sales>();
  for(const sale of sales){if(!sale.customerId)continue;const arr=customerSales.get(sale.customerId)??[];arr.push(sale);customerSales.set(sale.customerId,arr)}
  const lifetimeRows=[...customerSales.entries()].map(([customerId,rows])=>{const sorted=[...rows].sort((a,b)=>a.createdAt.getTime()-b.createdAt.getTime());const total=round(rows.reduce((a,x)=>a+x.total,0));const last=sorted[sorted.length-1].createdAt;const first=sorted[0].createdAt;return {customerId,orders:rows.length,lifetimeValue:total,averageOrderValue:round(total/rows.length),firstPurchaseAt:first.toISOString(),lastPurchaseAt:last.toISOString(),daysSinceLastPurchase:Math.floor((now.getTime()-last.getTime())/86400000),repeat:rows.length>1}});
  const customerMap=new Map(customers.map(c=>[c.id,c]));
  const repeatCustomers=lifetimeRows.filter(x=>x.repeat).length;
  const lifetimeValue=round(lifetimeRows.reduce((a,x)=>a+x.lifetimeValue,0));
  const retentionQueue=lifetimeRows.filter(x=>x.orders>=1&&x.daysSinceLastPurchase>=60).sort((a,b)=>b.lifetimeValue-a.lifetimeValue).slice(0,50).map(x=>({customerId:x.customerId,name:customerMap.get(x.customerId)?.name??"Customer",phone:customerMap.get(x.customerId)?.phone??null,orders:x.orders,lifetimeValue:x.lifetimeValue,lastPurchaseAt:x.lastPurchaseAt,daysSinceLastPurchase:x.daysSinceLastPurchase,segment:x.daysSinceLastPurchase>=120?"WIN_BACK":"RE_ENGAGE"}));
  const brands=[...new Set(orders.map(x=>x.brandId).filter(Boolean))].map(brandId=>({brandId,orders:orders.filter(x=>x.brandId===brandId).length,recordedOrderValue:round(orders.filter(x=>x.brandId===brandId&&x.orderValue!==null).reduce((a,x)=>a+(x.orderValue??0),0))}));
  return NextResponse.json({period:{from:sixMonthsAgo.toISOString(),to:now.toISOString(),currentMonthStart:thisMonth.toISOString()},targets:TARGETS,forecast:{method:"50% current-month daily pace + 50% trailing-three-completed-month average",currentMonthRecordedSales:round(currentValue),currentMonthSalesCount:currentSales.length,paceForecast,trendForecast,blendedForecast:forecast,averageCompletedMonthSales:round(monthlyAvg),averageCompletedMonthSaleCount:round(monthlyOrderAvg),revenueTargetProgress:Math.round(forecast/TARGETS.revenue*100),orderTargetProgress:Math.round(currentSales.length/TARGETS.orders*100)},monthlyHistory:completedMonths,customerMetrics:{customersWithSales:lifetimeRows.length,repeatCustomers,repeatRate:lifetimeRows.length?Math.round(repeatCustomers/lifetimeRows.length*100):0,recordedLifetimeSalesValue:lifetimeValue,averageRecordedLifetimeValue:lifetimeRows.length?round(lifetimeValue/lifetimeRows.length):0},retentionQueue,brandOrderSummary:brands});
 }catch(e){if(e instanceof Error&&e.message==="UNAUTHENTICATED")return NextResponse.json({error:"Please sign in."},{status:401});console.error("Sales forecast and retention intelligence failed",e);return NextResponse.json({error:"Unable to load sales forecast and retention intelligence."},{status:500})}
}
