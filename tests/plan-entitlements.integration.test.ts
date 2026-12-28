import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { PrismaClient, type Role, type Plan } from "@prisma/client";

const dbURL = process.env.DATABASE_URL || "";
const origin = process.env.ENTITLEMENT_TEST_URL || "";
const secret = process.env.AUTH_SECRET || "";
const expectedDB = "postgresql://ci:ci@127.0.0.1:5432/gemlog_entitlement_ci";
const expectedOrigin = "http://127.0.0.1:3200";
// This test writes synthetic fixtures only in isolated CI, never a runtime/customer DB.
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(dbURL, expectedDB);
assert.equal(origin, expectedOrigin);
assert.equal(secret, "gemlog-ci-only-entitlement-secret-2026");
const db = new PrismaClient();

async function fixture(plan: Plan, grantedFree = false, role: Role = "OWNER") {
  const nonce=randomUUID();
  const business=await db.business.create({data:{name:"Synthetic CI business", slug:"ci-"+nonce, plan, grantedFree}});
  const branch=await db.branch.create({data:{businessId:business.id,name:"CI branch",isMain:true}});
  const person=await db.staff.create({data:{businessId:business.id,branchId:branch.id,name:"CI-only staff",email:nonce+"@example.invalid",passwordHash:"unused-fixture-hash",role}});
  const token=await new SignJWT({staffId:person.id,businessId:business.id,businessName:business.name,name:person.name,email:person.email,role,roles:[role],branchId:branch.id}).setProtectedHeader({alg:"HS256"}).setExpirationTime("15m").sign(new TextEncoder().encode(secret));
  return { business, cookie:"baza_session="+token };
}
async function get(path:string,cookie?:string) {
  const res=await fetch(origin+path,{headers:cookie?{cookie}:{},redirect:"manual"});
  return res;
}
async function expectStatus(path:string,status:number,cookie?:string) {
  const res=await get(path,cookie);
  assert.equal(res.status,status,path);
  await res.arrayBuffer();
}

test("real authenticated HTTP and already-rendered paid form cannot retain Pro access after downgrade", async () => {
  try {
    const pro=await fixture("PRO");
    const comped=await fixture("STARTER",true);
    const staff=await fixture("PRO",false,"CRAFTSMAN");
    const purchases="/api/export/purchasing", orders="/api/export/orders?format=csv";
    await expectStatus(purchases,401);
    await expectStatus(purchases,200,pro.cookie);
    await expectStatus(orders,200,pro.cookie);
    await expectStatus(purchases,403,staff.cookie);
    await expectStatus(orders,403,staff.cookie);
    // Capture the application's own first-party supplier form during authorized access.
    // Native HTML Server Actions contain their opaque action key as a hidden input.
    const page=await get("/purchasing",pro.cookie);
    assert.equal(page.status,200);
    const html=await page.text();
    const form=[...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(x=>x[0]).find(x=>/name="name"/.test(x)&&/\$ACTION_ID_/.test(x));
    assert.ok(form,"Expected rendered create-supplier Server Action form");
    const actionName=form.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(actionName,"Expected opaque action field");
    const submit=async(name:string)=>{
      const body=new FormData();
      body.append(actionName!,"");
      body.append("name",name);
      const response=await fetch(origin+"/purchasing",{method:"POST",headers:{cookie:pro.cookie,origin},body,redirect:"manual"});
      await response.arrayBuffer();
    };
    // Keep exactly the same signed session and form. No UI navigation/refresh to hide the action.
    await db.business.update({where:{id:pro.business.id},data:{plan:"BASIC"}});
    await expectStatus(purchases,200,pro.cookie);
    await expectStatus(orders,403,pro.cookie);
    await db.business.update({where:{id:pro.business.id},data:{plan:"STARTER"}});
    await expectStatus(purchases,403,pro.cookie);
    await expectStatus(orders,403,pro.cookie);
    await expectStatus("/api/export/customers",200,pro.cookie); // ordinary starter capability unchanged
    await expectStatus(purchases,200,comped.cookie);
    await expectStatus(orders,200,comped.cookie);
    const denied="ci-denied-"+randomUUID();
    await submit(denied);
    assert.equal(await db.supplier.count({where:{businessId:pro.business.id,name:denied}}),0,"Downgraded action wrote a supplier");
    // Positive control proves this exact action field/form/session really invokes a mutation.
    await db.business.update({where:{id:pro.business.id},data:{plan:"BASIC"}});
    const enabled="ci-allowed-"+randomUUID();
    await submit(enabled);
    assert.equal(await db.supplier.count({where:{businessId:pro.business.id,name:enabled}}),1,"Authorized control must perform the action");
    assert.equal(await db.supplier.count({where:{businessId:comped.business.id,name:enabled}}),0);
  } finally {
    await db.$disconnect(); // DB destroyed by GitHub-hosted disposable job, not a cleanup against a shared database.
  }
});
