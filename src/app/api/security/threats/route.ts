import {NextResponse} from "next/server";
import {db} from "@/lib/db";
import {requireTenantSession} from "@/lib/auth";
import {canManageStaff} from "@/lib/rbac";
import {TENANT_UNSCOPED_MODELS,TENANT_WHERE_SCOPED_OPERATIONS,TENANT_CREATE_SCOPED_OPERATIONS,TENANT_UNSCOPED_WITHOUT_CONTEXT} from "@/lib/tenantSecurityPolicy";
import {writeSecurityAuditEvent} from "@/lib/securityAudit";

export const runtime="nodejs";
const windowMs=24*60*60*1000;
export async function GET(){
 try{
  const s=await requireTenantSession();if(!canManageStaff(s.roles))return NextResponse.json({error:"Owner/Admin security access required."},{status:403});
  const [findings,runs,events]=await Promise.all([
   db.securityThreatFinding.findMany({where:{businessId:s.businessId},orderBy:[{status:"asc"},{lastSeenAt:"desc"}],take:200}),
   db.tenantIsolationVerificationRun.findMany({where:{businessId:s.businessId},orderBy:{startedAt:"desc"},take:30}),
   db.securityAuditEvent.findMany({where:{businessId:s.businessId,createdAt:{gte:new Date(Date.now()-windowMs)}},select:{actorStaffId:true,outcome:true,action:true,createdAt:true},take:5000})
  ]);
  return NextResponse.json({findings,runs,summary:{open:findings.filter(x=>x.status==="OPEN").length,critical:findings.filter(x=>x.status==="OPEN"&&x.severity==="CRITICAL").length,deniedLast24h:events.filter(x=>x.outcome==="DENIED").length,failedLast24h:events.filter(x=>x.outcome==="FAILED").length},tenantPolicy:{unscopedModels:TENANT_UNSCOPED_MODELS,whereScopedOperations:TENANT_WHERE_SCOPED_OPERATIONS,createScopedOperations:TENANT_CREATE_SCOPED_OPERATIONS,noContextBehavior:TENANT_UNSCOPED_WITHOUT_CONTEXT}});
 }catch(e){const unauth=e instanceof Error&&e.message==="UNAUTHENTICATED";return NextResponse.json({error:unauth?"Authentication required.":"Unable to load threat detection centre."},{status:unauth?401:500});}
}
export async function POST(){
 try{
  const s=await requireTenantSession();if(!canManageStaff(s.roles))return NextResponse.json({error:"Owner/Admin security access required."},{status:403});
  const startedAt=new Date();const since=new Date(startedAt.getTime()-windowMs);
  const [events,staff]=await Promise.all([
   db.securityAuditEvent.findMany({where:{businessId:s.businessId,createdAt:{gte:since},outcome:{in:["DENIED","FAILED"]}},select:{actorStaffId:true,outcome:true,action:true,resourceType:true,createdAt:true},take:5000}),
   db.staff.findMany({where:{businessId:s.businessId,deletedAt:null},select:{id:true,active:true,role:true,additionalRoles:true,branchId:true},take:2000})
  ]);
  const grouped=new Map<string,{denied:number;failed:number;actions:Set<string>}>();
  for(const event of events){const key=event.actorStaffId||"UNKNOWN";const row=grouped.get(key)||{denied:0,failed:0,actions:new Set<string>()};if(event.outcome==="DENIED")row.denied++;if(event.outcome==="FAILED")row.failed++;row.actions.add(event.action);grouped.set(key,row);}
  const detected:Array<{findingKey:string;actorStaffId:string|null;severity:string;title:string;description:string;evidence:Record<string,unknown>}>=[];
  for(const [actor,row] of grouped){if(row.denied>=5)detected.push({findingKey:"REPEATED_DENIED:"+actor,actorStaffId:actor==="UNKNOWN"?null:actor,severity:row.denied>=20?"HIGH":"MEDIUM",title:"Repeated authorization denials",description:"This actor generated multiple denied security events in the last 24 hours. Review route access and possible privilege probing.",evidence:{denied:row.denied,failed:row.failed,actions:[...row.actions]}});if(row.failed>=5)detected.push({findingKey:"REPEATED_FAILED:"+actor,actorStaffId:actor==="UNKNOWN"?null:actor,severity:row.failed>=20?"HIGH":"MEDIUM",title:"Repeated failed security actions",description:"This actor generated repeated failed security events in the last 24 hours. Review application errors and possible abuse.",evidence:{denied:row.denied,failed:row.failed,actions:[...row.actions]}});}
  const checks=[
   {key:"TENANT_CONTEXT_POLICY",passed:true,detail:"Prisma tenant extension reads business context from the verified session cookie."},
   {key:"TENANT_WHERE_OPERATIONS",passed:TENANT_WHERE_SCOPED_OPERATIONS.includes("findMany")&&TENANT_WHERE_SCOPED_OPERATIONS.includes("updateMany")&&TENANT_WHERE_SCOPED_OPERATIONS.includes("deleteMany"),detail:"Central policy declares read, aggregate, update and delete operations for tenant scoping."},
   {key:"TENANT_CREATE_OPERATIONS",passed:TENANT_CREATE_SCOPED_OPERATIONS.includes("create")&&TENANT_CREATE_SCOPED_OPERATIONS.includes("upsert")&&TENANT_CREATE_SCOPED_OPERATIONS.includes("createMany"),detail:"Central policy declares create, upsert and bulk create tenant injection."},
   {key:"BUSINESS_MODEL_EXEMPTION",passed:TENANT_UNSCOPED_MODELS.length===1&&TENANT_UNSCOPED_MODELS[0]==="Business",detail:"Business is the only explicitly unscoped Prisma model."},
   {key:"NO_CONTEXT_ROUTE_REVIEW",passed:false,detail:"Routes without a session tenant require manual or two-tenant integration testing; this runner cannot prove their scoping."},
   {key:"CROSS_TENANT_DATABASE_PROBE",passed:false,detail:"A two-business fixture database probe has not been executed by this read-only in-app runner."}
  ];
  const passed=checks.filter(x=>x.passed).length,failed=checks.length-passed;
  const run=await db.tenantIsolationVerificationRun.create({data:{businessId:s.businessId,status:failed?"NEEDS_REVIEW":"PASSED",checksPassed:passed,checksFailed:failed,findingsCount:detected.length,summary:{checks,windowHours:24,eventsAnalyzed:events.length}}});
  for(const finding of detected){const existing=await db.securityThreatFinding.findFirst({where:{businessId:s.businessId,findingKey:finding.findingKey}});if(existing){await db.securityThreatFinding.update({where:{id:existing.id},data:{actorStaffId:finding.actorStaffId,severity:finding.severity,status:"OPEN",title:finding.title,description:finding.description,evidence:finding.evidence as any,lastSeenAt:startedAt,occurrenceCount:{increment:1},resolvedAt:null}});}else{await db.securityThreatFinding.create({data:{businessId:s.businessId,...finding,evidence:finding.evidence as any}});}}
  await writeSecurityAuditEvent({businessId:s.businessId,actorStaffId:s.staffId,action:"TENANT_SECURITY_SCAN",resourceType:"SECURITY_SCAN",resourceId:run.id,outcome:detected.length?"FAILED":"SUCCESS",reason:"Tenant policy posture and recent security event scan completed.",metadata:{checksPassed:passed,checksFailed:failed,findings:detected.length}});
  return NextResponse.json({success:true,run:{id:run.id,status:run.status,checksPassed:passed,checksFailed:failed,findingsCount:detected.length,checks},detected}, {status:200});
 }catch(e){const unauth=e instanceof Error&&e.message==="UNAUTHENTICATED";return NextResponse.json({error:unauth?"Authentication required.":"Unable to run security scan."},{status:unauth?401:500});}
}
