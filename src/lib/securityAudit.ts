import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";

export async function writeSecurityAuditEvent(input:{
 businessId:string;actorStaffId?:string|null;action:string;resourceType:string;resourceId?:string|null;outcome?:"SUCCESS"|"DENIED"|"FAILED";reason?:string|null;ipAddress?:string|null;userAgent?:string|null;metadata?:Record<string,unknown>|null;
}){
 const ipHash=input.ipAddress?createHash("sha256").update(input.ipAddress).digest("hex"):null;
 return db.securityAuditEvent.create({data:{businessId:input.businessId,actorStaffId:input.actorStaffId??null,action:input.action,resourceType:input.resourceType,resourceId:input.resourceId??null,outcome:input.outcome??"SUCCESS",reason:input.reason??null,ipAddressHash:ipHash,userAgent:input.userAgent?.slice(0,300)??null,metadata:input.metadata as any??undefined}});
}
