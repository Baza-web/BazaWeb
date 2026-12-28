import test from "node:test";
import assert from "node:assert/strict";
import {TENANT_UNSCOPED_MODELS,TENANT_WHERE_SCOPED_OPERATIONS,TENANT_CREATE_SCOPED_OPERATIONS,TENANT_UNSCOPED_WITHOUT_CONTEXT} from "../../src/lib/tenantSecurityPolicy";

test("Business is the only explicitly unscoped Prisma model",()=>{
 assert.deepEqual(TENANT_UNSCOPED_MODELS,["Business"]);
});
test("read, aggregate, update and delete operations are covered by tenant where policy",()=>{
 for(const operation of ["findFirst","findFirstOrThrow","findUnique","findUniqueOrThrow","findMany","count","aggregate","groupBy","update","updateMany","delete","deleteMany"])assert.ok((TENANT_WHERE_SCOPED_OPERATIONS as readonly string[]).includes(operation),operation);
});
test("create, bulk create and upsert operations are covered by tenant data policy",()=>{
 for(const operation of ["create","createMany","createManyAndReturn","upsert"])assert.ok((TENANT_CREATE_SCOPED_OPERATIONS as readonly string[]).includes(operation),operation);
});
test("no-session query behavior is explicitly marked for caller-owned tenant resolution",()=>{
 assert.equal(TENANT_UNSCOPED_WITHOUT_CONTEXT,"EXPLICIT_CALLER_RESPONSIBILITY");
});
